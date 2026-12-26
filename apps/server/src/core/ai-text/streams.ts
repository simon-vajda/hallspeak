import type { Db } from '../../db/client';
import { logger } from '../../lib/log';
import { aiTextSetup, getChannelById } from '../channels.service';
import { getEventById } from '../events.service';
import { type ChannelTap, channelStatus, isOnline, tapChannel } from '../media';
import { type Notification, notifications } from '../notifications';
import { presence } from '../presence';
import type {
  AiTextProvider,
  AiTextProviderId,
  StreamFailure,
  TextStream,
  TextUpdate,
} from './provider';
import { type StreamPhase, streamKey, type Viewer, viewerStatus, wantedStreams } from './wanted';

const log = logger('ai-text');

/** Shorter than the time a provider keeps a silent stream open, and longer than a cough. */
export const SOURCE_GRACE_MS = 10_000;
const RETRY_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000];
/** For a failure only an admin can end. Trying anyway is how text returns without a visit. */
const ADMIN_RETRY_MS = 60_000;

export interface Panel {
  eventId: number;
  channelId: number;
  socketId: string;
}

/** One wanted source and language, across every stream opened for it. */
interface Run {
  readonly key: string;
  readonly eventId: number;
  readonly sourceId: number;
  readonly language: string;
  transmitting: boolean;
  phase: StreamPhase;
  /** Temporary failures since words last arrived. */
  failures: number;
  open: { id: number; since: number; stream: TextStream | null; tap: ChannelTap | null } | null;
  /** The end of the grace period while a stream is open, or the next attempt while none is. */
  timer: NodeJS.Timeout | null;
}

export interface AiTextStreamsOptions {
  db: Db;
  key: () => { provider: AiTextProviderId; apiKey: string } | null;
  providers: Record<AiTextProviderId, AiTextProvider>;
}

/**
 * Keeps provider streams open exactly while somebody on air is reading them and the source
 * is speaking, because the provider charges for the time a stream is open.
 *
 * Nothing starts or stops a stream directly. Whatever changes, one step reads the current
 * state and closes or opens the difference, so reconnects, handovers and admin edits may
 * arrive in any order.
 */
export class AiTextStreams {
  private readonly panels = new Map<string, Panel>();
  private readonly runs = new Map<string, Run>();
  /** The last status sent to each studio, so an unchanged one is not sent again. */
  private readonly sent = new Map<string, string>();
  private viewers: Viewer[] = [];
  private streamCount = 0;
  private readonly unsubscribe: () => void;

  constructor(private readonly options: AiTextStreamsOptions) {
    this.unsubscribe = notifications.subscribe((notification) => this.observe(notification));
  }

  /** The studio showed or hid its panel. A socket that goes away hides it. */
  setPanel(panel: Panel, on: boolean): void {
    if (on) {
      this.panels.set(panel.socketId, panel);
    } else if (!this.panels.delete(panel.socketId)) {
      return;
    }
    this.reconcile();
  }

  close(): void {
    this.unsubscribe();
    this.panels.clear();
    this.viewers = [];
    for (const run of [...this.runs.values()]) {
      this.end(run, 'shutdown');
    }
  }

  private observe(notification: Notification): void {
    switch (notification.type) {
      case 'producer-closed':
        // A deliberate end is not an interruption to wait out.
        if (notification.reason === 'ended') {
          for (const run of [...this.runs.values()]) {
            if (run.sourceId === notification.channelId) {
              this.end(run, 'source ended');
            }
          }
        }
        this.reconcile();
        return;
      case 'producer-opened':
      case 'producer-paused':
      case 'producer-resumed':
      case 'claim-changed':
      case 'channels-changed':
        this.reconcile();
        return;
      case 'ai-text-key-changed':
        for (const run of [...this.runs.values()]) {
          this.end(run, 'key changed');
        }
        this.reconcile();
        return;
      default:
        return;
    }
  }

  /** Guarded, because timers call it and an exception escaping one ends the process. */
  private reconcile(): void {
    try {
      this.viewers = this.readViewers();
      const wanted = wantedStreams(this.viewers, this.options.key() !== null);
      for (const run of [...this.runs.values()]) {
        if (!wanted.has(run.key)) {
          this.end(run, 'not needed');
        }
      }
      for (const [key, { transmitting, ...stream }] of wanted) {
        const run = this.runs.get(key);
        if (run) {
          this.setTransmitting(run, transmitting);
        } else if (transmitting) {
          const opened: Run = {
            key,
            ...stream,
            transmitting,
            phase: 'starting',
            failures: 0,
            open: null,
            timer: null,
          };
          this.runs.set(key, opened);
          this.connect(opened);
        }
      }
      this.publishStatuses();
    } catch (cause) {
      log.error({ err: cause }, 'could not update the AI text streams');
    }
  }

  private readViewers(): Viewer[] {
    const viewers: Viewer[] = [];
    for (const { eventId, channelId, socketId } of this.panels.values()) {
      if (presence.holder(channelId) !== socketId || !isOnline(eventId, channelId)) {
        continue;
      }
      const channel = getChannelById(this.options.db, channelId);
      const setup = channel && aiTextSetup(channel);
      if (!setup) {
        continue;
      }
      const { sourceChannelId: sourceId, targetLanguage: language } = setup;
      const source = this.sourceState(eventId, sourceId);
      viewers.push({ socketId, eventId, channelId, sourceId, language, source });
    }
    return viewers;
  }

  private sourceState(eventId: number, sourceId: number): Viewer['source'] {
    if (!getChannelById(this.options.db, sourceId)?.enabled) {
      return 'closed';
    }
    const { online, muted } = channelStatus(eventId, sourceId);
    if (!online) {
      return 'off';
    }
    return muted ? 'muted' : 'live';
  }

  private setTransmitting(run: Run, transmitting: boolean): void {
    if (run.transmitting === transmitting) {
      return;
    }
    run.transmitting = transmitting;
    if (!run.open) {
      return;
    }
    if (transmitting) {
      this.clearTimer(run);
      return;
    }
    run.open.stream?.finalize();
    this.setTimer(run, SOURCE_GRACE_MS, () => this.end(run, 'source paused'));
  }

  // --- one run ----------------------------------------------------------------

  private connect(run: Run): void {
    const key = this.options.key();
    if (!key) {
      return;
    }
    const open: Run['open'] = {
      id: ++this.streamCount,
      since: Date.now(),
      stream: null,
      tap: null,
    };
    run.open = open;
    run.phase = 'starting';
    log.info({ ...this.subject(run), stream: open.id }, 'AI text stream opened');
    const fail = (failure: StreamFailure) => {
      if (run.open === open) {
        this.failed(run, failure);
      }
    };
    try {
      const stream = this.options.providers[key.provider].openStream({
        apiKey: key.apiKey,
        targetLanguage: run.language,
        context: getEventById(this.options.db, run.eventId)?.aiTextContext ?? null,
        onText: (update) => this.deliver(run, open.id, update),
        onFailure: fail,
      });
      if (run.open !== open) {
        stream.close();
        return;
      }
      open.stream = stream;
      open.tap = tapChannel(
        { eventId: run.eventId, channelId: run.sourceId },
        {
          onPacket: (packet) => stream.write(packet),
          onFailure: () => fail('temporary'),
        },
      );
    } catch (cause) {
      log.error({ err: cause }, 'could not open an AI text stream');
      fail('temporary');
    }
  }

  private deliver(run: Run, stream: number, update: TextUpdate): void {
    run.failures = 0;
    if (run.phase === 'starting') {
      run.phase = 'translating';
      this.publishStatuses();
    }
    for (const viewer of this.viewers) {
      if (streamKey(viewer) === run.key) {
        const { channelId, socketId } = viewer;
        notifications.publish({
          type: 'ai-text-update',
          channelId,
          socketId,
          update: { stream, ...update },
        });
      }
    }
  }

  private failed(run: Run, failure: StreamFailure): void {
    const hadWords = run.phase === 'translating';
    this.disconnect(run, failure);
    if (!run.transmitting) {
      // Nothing to translate right now; the source coming back opens a fresh stream.
      this.end(run, failure);
    } else if (failure === 'session_limit' && hadWords) {
      this.connect(run);
    } else {
      run.phase = failure;
      this.setTimer(run, this.retryDelay(run, failure), () => {
        if (run.transmitting) {
          this.connect(run);
        } else {
          this.end(run, failure);
        }
      });
    }
    this.reconcile();
  }

  private retryDelay(run: Run, failure: StreamFailure): number {
    if (failure !== 'temporary' && failure !== 'session_limit') {
      return ADMIN_RETRY_MS;
    }
    const delay = RETRY_DELAYS_MS[Math.min(run.failures, RETRY_DELAYS_MS.length - 1)];
    run.failures += 1;
    return delay ?? ADMIN_RETRY_MS;
  }

  /** Ends the open stream, if there is one, and keeps the run. */
  private disconnect(run: Run, reason: string): void {
    this.clearTimer(run);
    const { open } = run;
    if (!open) {
      return;
    }
    run.open = null;
    open.tap?.close();
    // Hands over the words that had not settled, so it comes before anything forgets who
    // is reading them.
    open.stream?.close();
    log.info(
      { ...this.subject(run), stream: open.id, reason, durationMs: Date.now() - open.since },
      'AI text stream closed',
    );
  }

  private end(run: Run, reason: string): void {
    this.disconnect(run, reason);
    this.runs.delete(run.key);
  }

  private setTimer(run: Run, delayMs: number, act: () => void): void {
    this.clearTimer(run);
    run.timer = setTimeout(() => {
      run.timer = null;
      try {
        act();
      } catch (cause) {
        log.error({ err: cause }, 'an AI text timer failed');
      }
      this.reconcile();
    }, delayMs);
    run.timer.unref();
  }

  private clearTimer(run: Run): void {
    if (run.timer) {
      clearTimeout(run.timer);
      run.timer = null;
    }
  }

  private subject(run: Run) {
    return { eventId: run.eventId, sourceId: run.sourceId, language: run.language };
  }

  // --- statuses ---------------------------------------------------------------

  private publishStatuses(): void {
    const hasKey = this.options.key() !== null;
    const current = new Set(this.viewers.map((viewer) => viewer.socketId));
    for (const socketId of this.sent.keys()) {
      if (!current.has(socketId)) {
        this.sent.delete(socketId);
      }
    }
    for (const viewer of this.viewers) {
      const status = viewerStatus(viewer, hasKey, this.runs.get(streamKey(viewer))?.phase);
      const text = JSON.stringify(status);
      if (this.sent.get(viewer.socketId) !== text) {
        this.sent.set(viewer.socketId, text);
        const { channelId, socketId } = viewer;
        notifications.publish({ type: 'ai-text-status', channelId, socketId, status });
      }
    }
  }
}
