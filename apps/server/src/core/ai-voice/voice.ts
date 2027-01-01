import { logger } from '../../lib/log';
import type { AiVoiceSetup } from '../channels.service';
import {
  type ChannelTap,
  openVoiceProducer,
  tapChannel,
  type VoiceProducer,
  voiceDemand,
} from '../media';
import { retryDelay, SLOW_RETRY_MS } from '../provider-retry';
import { openSourceDecoder, openVoiceEncoder, type VoiceEncoder } from './opus';
import { isSilent, levelOf, Playout } from './playout';
import type { VoiceFailure, VoiceSession, VoiceSessionOptions, VoiceWords } from './provider';
import type { KeyProblem, SessionPhase, SourceState } from './state';

const log = logger('ai-voice');

/** Covers a reload or a change of network, so that the audience of one does not start over. */
export const LINGER_MS = 20_000;
/** Operators mute during songs, and a session that is still open is back without a start. */
export const MUTED_SESSION_MS = 10 * 60_000;
/** The longest the voice goes on after its source stopped. */
export const FINISH_MS = 10_000;
/** Connected and without a word for this long, the voice is not starting but waiting. */
export const QUIET_START_MS = 5_000;

/**
 * How far the voice usually runs behind the speaker, and how long it then has to be silent
 * before it counts as having said everything. The provider announces no end.
 */
const USUAL_DELAY_MS = 4_000;
const QUIET_MS = 1_000;

const TICK_MS = 100;
const SILENT_TICK = new Int16Array(1_600);

/** A session is changed for the next one at a pause in the speech, or this long before its end. */
const SWITCH_MARGIN_MS = 15_000;
const PAUSE_SAMPLES = 0.3 * 16_000;
const PAUSE_LEVEL = 250;
const RENEW_RETRY_MS = 2_000;
const REOPEN_MS = 2_000;

export interface VoiceChannel {
  eventId: number;
  channelId: number;
  slug: string;
}

export interface VoiceInput {
  setup: AiVoiceSetup;
  source: SourceState;
  /** Why the source is off: `dropped` may come back, and guests' pages wait for it. */
  sourceEnd: 'ended' | 'dropped';
  muted: boolean;
  hasKey: boolean;
}

/** What a voice needs from the manager that owns it. */
export interface VoiceHost {
  openSession(
    channel: VoiceChannel,
    setup: AiVoiceSetup,
    callbacks: Pick<
      VoiceSessionOptions,
      'onReady' | 'onSound' | 'onWords' | 'onExpiring' | 'onFailure'
    >,
  ): VoiceSession;
  onWords(session: number, words: VoiceWords): void;
  /** Null once a session proved the key. */
  onProblem(problem: KeyProblem | null): void;
  /** Something a control page or a guest may see has changed. */
  onChange(): void;
}

interface OpenSession {
  id: number;
  since: number;
  session: VoiceSession | null;
  ready: boolean;
  /** When it last received sound of the speaker, and last returned speech. */
  heardAt: number;
  spokeAt: number;
  /** When the provider ends it, once it has said so, which it does a single time. */
  expiresAt: number | null;
}

type TimerName = 'linger' | 'retry' | 'renewal' | 'reopen' | 'quietStart' | 'idleSession';

let sessionCount = 0;

/**
 * One AI voice while its source is on air: the producer guests listen to, and behind it the
 * session that translates, which exists only while somebody listens.
 *
 * `update` is told the current facts and applies the difference, so the facts may change in
 * any order.
 */
export class Voice {
  phase: SessionPhase = 'idle';
  private input: VoiceInput | null = null;
  private closed = false;

  private producer: VoiceProducer | null = null;
  private opening = false;
  /** The producer is meant to be muted, so encoding for it would be wasted. */
  private silenced = false;
  private encoder: VoiceEncoder | null = null;
  private encoderLoading = false;
  private readonly playout: Playout;

  private guests = 0;
  private listeners = 0;
  private linger: NodeJS.Timeout | null = null;

  /** Sound of the speaker is going to the provider. */
  private feeding = false;
  private tap: { close(): void } | null = null;
  /** How long the speaker has been silent, in samples. */
  private pause = 0;
  /** When the speaker's sound stopped and silence took its place, until all is said. */
  private settlingSince: number | null = null;
  private ticker: NodeJS.Timeout | null = null;

  private current: OpenSession | null = null;
  /** Set up to follow `current` before the provider ends it. */
  private next: OpenSession | null = null;
  /** Finishing its last sentence after `current` has taken over, whose sound is held back. */
  private previous: OpenSession | null = null;
  private held: Int16Array[] = [];

  /** The next attempt while interrupted. */
  private retry: NodeJS.Timeout | null = null;
  private renewal: NodeJS.Timeout | null = null;
  private reopen: NodeJS.Timeout | null = null;
  private quietStart: NodeJS.Timeout | null = null;
  private idleSession: NodeJS.Timeout | null = null;
  private failures = 0;

  constructor(
    private readonly channel: VoiceChannel,
    private readonly host: VoiceHost,
  ) {
    this.playout = new Playout({
      hasAudience: () => this.listeners > 0 && !this.silenced && this.encoder !== null,
      play: this.guarded((frame: Int16Array) => {
        if (this.encoder) {
          this.producer?.send(this.encoder.encode(frame));
        }
      }),
    });
  }

  /** The source has stopped, and what the speaker had said by then is still being spoken. */
  get finishing(): boolean {
    return this.settlingSince !== null && this.input?.muted === false;
  }

  /** False once the source is off and nothing is left to say; the voice is closed by then. */
  get onAir(): boolean {
    return !this.closed;
  }

  /** A session is open or about to be tried again, so this voice finds out about the key. */
  get trying(): boolean {
    return this.current !== null || this.retry !== null;
  }

  update(input: VoiceInput): void {
    if (this.closed) {
      return;
    }
    const before = this.input;
    this.input = input;
    if (before && !sameSetup(before.setup, input.setup)) {
      this.restart();
    }
    this.readDemand();

    const wanted = this.listeners > 0 || this.linger !== null;
    const feed = input.source === 'live' && !input.muted && wanted && input.hasKey;
    if (feed) {
      this.feed();
    } else {
      this.starve(input, wanted);
    }
    const gone = this.settlingSince === null || !this.producer || this.producer.closed;
    if (input.source === 'missing' || (input.source === 'off' && gone)) {
      this.close(input.sourceEnd);
      return;
    }
    this.keepProducer(input);
    if (this.listeners > 0 || this.current) {
      this.loadEncoder();
      this.playout.start();
    } else {
      this.playout.stop();
    }
  }

  /** Drops every session, so that the next one is opened with what holds now. */
  restart(): void {
    this.closeSessions('changed');
    this.closeTap();
    this.feeding = false;
    this.settlingSince = null;
    this.playout.clear();
    this.failures = 0;
    this.setPhase('idle');
  }

  /** The provider can be reached again, as far as another voice could tell. */
  retryNow(): void {
    if (this.retry) {
      this.clear('retry');
      this.host.onChange();
    }
  }

  close(reason: 'ended' | 'dropped'): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.closeSessions('off air');
    this.closeTap();
    this.settlingSince = null;
    this.clear('linger');
    this.clear('reopen');
    this.stopTicker();
    this.playout.stop();
    this.playout.clear();
    this.encoder?.free();
    this.encoder = null;
    this.phase = 'idle';
    this.producer?.close(reason);
  }

  // --- what is wanted ---------------------------------------------------------

  private readDemand(): void {
    const { guests, listenIns } = voiceDemand(this.channel);
    if (guests > 0) {
      this.clear('linger');
    } else if (this.guests > 0) {
      this.after('linger', LINGER_MS, () => this.host.onChange());
    }
    this.guests = guests;
    this.listeners = guests + listenIns;
  }

  private feed(): void {
    this.settlingSince = null;
    this.clear('idleSession');
    if (this.retry) {
      return;
    }
    if (!this.feeding) {
      this.feeding = true;
      this.pause = 0;
      this.openTap();
    }
    if (!this.current) {
      this.connect();
    } else if (this.current.expiresAt !== null && !this.next && !this.renewal) {
      this.renew();
    }
  }

  private starve(input: VoiceInput, wanted: boolean): void {
    const stopped = this.feeding;
    this.feeding = false;
    this.closeTap();
    this.clear('retry');
    this.failures = 0;
    this.dropNext();
    if (input.muted) {
      this.playout.clear();
      this.held = [];
      this.retire();
    }
    if (!wanted || !input.hasKey || !this.current || (input.muted && input.source === 'off')) {
      this.closeSessions(wanted ? 'not needed' : 'nobody is listening');
      this.settlingSince = null;
      this.playout.clear();
      this.setPhase('idle');
      return;
    }
    if (stopped) {
      // The provider holds the last words back until it hears that the speaker stopped. After
      // the operator's mute they are fetched too and thrown away, or the voice would begin
      // with them once it is unmuted, however long that takes.
      this.settlingSince = Date.now();
      this.startTicker();
      this.after('idleSession', MUTED_SESSION_MS, () => {
        this.closeSessions('muted for too long');
        this.setPhase('idle');
      });
    }
  }

  private keepProducer(input: VoiceInput): void {
    if (this.producer?.closed) {
      this.producer = null;
    }
    const paused = input.muted || (input.source === 'muted' && this.settlingSince === null);
    this.silenced = paused;
    if (this.producer) {
      this.producer.setPaused(paused).catch((cause: unknown) => {
        log.error({ err: cause, ...this.channel }, 'could not mute or unmute an AI voice');
      });
      return;
    }
    if (this.opening || this.reopen) {
      return;
    }
    this.opening = true;
    openVoiceProducer(this.channel, { paused })
      .then((producer) => {
        if (this.closed) {
          producer.close('dropped');
          return;
        }
        this.producer = producer;
        this.host.onChange();
      })
      .catch((cause: unknown) => {
        log.error({ err: cause, ...this.channel }, 'could not put an AI voice on air');
        if (!this.closed) {
          this.after('reopen', REOPEN_MS, () => this.host.onChange());
        }
      })
      .finally(() => {
        this.opening = false;
      });
  }

  // --- the speaker's sound ----------------------------------------------------

  private openTap(): void {
    const sourceId = this.input?.setup.sourceChannelId;
    if (sourceId == null) {
      return;
    }
    let tap: ChannelTap | null = null;
    let free = () => {};
    let open = true;
    const handle = {
      close: () => {
        open = false;
        tap?.close();
        free();
        free = () => {};
      },
    };
    this.tap = handle;
    const broken = (cause: unknown, message: string) => {
      if (open) {
        log.error({ err: cause, ...this.channel }, message);
        handle.close();
        this.feeding = false;
        this.failed(this.current, 'temporary');
      }
    };
    openSourceDecoder()
      .then((decoder) => {
        if (!open) {
          decoder.free();
          return;
        }
        free = () => decoder.free();
        tap = tapChannel(
          { eventId: this.channel.eventId, channelId: sourceId },
          {
            onPacket: this.guarded((packet) => {
              const sound = open ? decoder.push(packet) : null;
              if (sound) {
                this.hear(sound);
              }
            }),
            onFailure: () => broken(undefined, 'could not read the source of an AI voice'),
          },
        );
      })
      .catch((cause: unknown) => broken(cause, 'could not load the audio codec'));
  }

  private closeTap(): void {
    this.tap?.close();
    this.tap = null;
  }

  private hear(sound: Int16Array): void {
    if (!this.feeding) {
      return;
    }
    this.pause = levelOf(sound) < PAUSE_LEVEL ? this.pause + sound.length : 0;
    const switchBy = (this.current?.expiresAt ?? 0) - SWITCH_MARGIN_MS;
    if (this.next?.ready && (this.pause >= PAUSE_SAMPLES || Date.now() >= switchBy)) {
      this.switchSession(this.next);
    }
    if (this.current) {
      this.current.heardAt = Date.now();
      this.current.session?.write(sound);
    }
  }

  // --- sessions ---------------------------------------------------------------

  private connect(): void {
    this.current = this.open();
    if (!this.current.session) {
      this.failed(this.current, 'temporary');
      return;
    }
    // After a failure the voice stays interrupted until it is known to be reachable, rather
    // than announcing a start with every attempt.
    if (this.phase !== 'interrupted') {
      this.setPhase('starting');
    }
  }

  private open(): OpenSession {
    sessionCount += 1;
    const now = Date.now();
    const opened: OpenSession = {
      id: sessionCount,
      since: now,
      session: null,
      ready: false,
      heardAt: now,
      spokeAt: 0,
      expiresAt: null,
    };
    const { setup } = this.input as VoiceInput;
    log.info(
      { ...this.channel, language: setup.targetLanguage, session: opened.id },
      'AI voice session opened',
    );
    const live = () => [this.current, this.next, this.previous].includes(opened);
    try {
      opened.session = this.host.openSession(this.channel, setup, {
        onReady: () => live() && this.ready(opened),
        onSound: (sound) => live() && this.speak(opened, sound),
        onWords: (words) => live() && this.words(opened, words),
        onExpiring: (remainingMs) => live() && this.expiring(opened, remainingMs),
        onFailure: (failure) => live() && this.failed(opened, failure),
      });
    } catch (cause) {
      log.error({ err: cause, ...this.channel }, 'could not open an AI voice session');
    }
    return opened;
  }

  private ready(opened: OpenSession): void {
    opened.ready = true;
    this.host.onProblem(null);
    if (opened !== this.current) {
      return;
    }
    if (this.phase === 'interrupted') {
      this.setPhase('starting');
    }
    this.after('quietStart', QUIET_START_MS, () => {
      if (this.phase === 'starting') {
        this.setPhase('waiting');
      }
    });
  }

  private speak(opened: OpenSession, sound: Int16Array): void {
    if (!isSilent(sound)) {
      opened.spokeAt = Date.now();
      if (opened === this.current) {
        this.failures = 0;
        this.clear('quietStart');
        this.setPhase('speaking');
      }
    }
    if (this.input?.muted) {
      return;
    }
    if (opened === this.current && this.previous) {
      this.held.push(sound);
    } else if (opened !== this.next) {
      this.playout.push(sound);
    }
  }

  private words(opened: OpenSession, words: VoiceWords): void {
    if (opened === this.current && words.original.final !== '') {
      this.clear('quietStart');
    }
    this.host.onWords(opened.id, words);
  }

  private expiring(opened: OpenSession, remainingMs: number): void {
    opened.expiresAt = Date.now() + remainingMs;
    if (opened !== this.current || this.next) {
      return;
    }
    if (this.feeding) {
      this.renew();
    } else if (this.settlingSince === null) {
      this.closeSessions('expired');
      this.setPhase('idle');
    }
  }

  private renew(): void {
    const next = this.open();
    this.next = next;
    if (!next.session) {
      this.failed(next, 'temporary');
    }
  }

  /** The speaker is sent to one session at a time, so nothing is translated twice. */
  private switchSession(next: OpenSession): void {
    this.retire();
    this.previous = this.current;
    this.current = next;
    this.next = null;
    this.startTicker();
  }

  /** The session before has said everything, or is given up on; the one after may speak. */
  private retire(): void {
    if (!this.previous) {
      return;
    }
    this.end(this.previous, 'replaced');
    this.previous = null;
    for (const sound of this.held.splice(0)) {
      this.playout.push(sound);
    }
  }

  private failed(opened: OpenSession | null, failure: VoiceFailure): void {
    if (opened && opened === this.previous) {
      this.retire();
      return;
    }
    if (opened && opened === this.next) {
      this.end(opened, failure);
      this.next = null;
      this.after('renewal', RENEW_RETRY_MS, () => {
        if (this.feeding && this.current && !this.next) {
          this.renew();
        }
      });
      return;
    }
    if (opened && opened !== this.current) {
      return;
    }
    this.clear('quietStart');
    if (this.current) {
      this.end(this.current, failure);
      this.current = null;
    }
    if (failure === 'key_rejected' || failure === 'no_credit') {
      this.host.onProblem(failure);
    }
    const next = this.next;
    if (next) {
      // The provider ended the session before a pause came.
      this.current = next;
      this.next = null;
      this.host.onChange();
      return;
    }
    if (this.input?.muted || this.input?.source !== 'live') {
      this.setPhase('idle');
      this.host.onChange();
      return;
    }
    this.setPhase('interrupted');
    this.after('retry', this.retryDelay(failure), () => this.host.onChange());
    this.host.onChange();
  }

  private retryDelay(failure: VoiceFailure): number {
    if (failure !== 'temporary') {
      return SLOW_RETRY_MS;
    }
    const delay = retryDelay(this.failures);
    this.failures += 1;
    return delay;
  }

  private dropNext(): void {
    this.clear('renewal');
    if (this.next) {
      this.end(this.next, 'not needed');
      this.next = null;
    }
  }

  private closeSessions(reason: string): void {
    this.clear('retry');
    this.clear('quietStart');
    this.clear('idleSession');
    this.held = [];
    this.retire();
    this.dropNext();
    if (this.current) {
      this.end(this.current, reason);
      this.current = null;
    }
  }

  private end(opened: OpenSession, reason: string): void {
    opened.session?.close();
    log.info(
      {
        ...this.channel,
        session: opened.id,
        reason,
        durationMs: Date.now() - opened.since,
      },
      'AI voice session closed',
    );
  }

  // --- letting a session finish -----------------------------------------------

  private startTicker(): void {
    this.ticker ??= setInterval(
      this.guarded(() => this.tick()),
      TICK_MS,
    );
  }

  private stopTicker(): void {
    if (this.ticker) {
      clearInterval(this.ticker);
      this.ticker = null;
    }
  }

  private tick(): void {
    const now = Date.now();
    if (this.previous) {
      this.previous.session?.write(SILENT_TICK);
      if (hasFinished(this.previous, now) || now - this.previous.heardAt >= FINISH_MS) {
        this.retire();
      }
    }
    if (this.settlingSince !== null) {
      this.current?.session?.write(SILENT_TICK);
      const said =
        !this.previous &&
        (!this.current || hasFinished(this.current, now)) &&
        this.playout.waitingMs === 0;
      if (said || now - this.settlingSince >= FINISH_MS) {
        this.settlingSince = null;
        this.playout.clear();
        this.host.onChange();
      }
    }
    if (!this.previous && this.settlingSince === null) {
      this.stopTicker();
    }
  }

  // --- small things -----------------------------------------------------------

  private loadEncoder(): void {
    if (this.encoder || this.encoderLoading) {
      return;
    }
    this.encoderLoading = true;
    openVoiceEncoder()
      .then((encoder) => {
        if (this.closed) {
          encoder.free();
        } else {
          this.encoder = encoder;
        }
      })
      .catch((cause: unknown) => {
        log.error({ err: cause, ...this.channel }, 'could not load the audio codec');
      })
      .finally(() => {
        this.encoderLoading = false;
      });
  }

  private setPhase(phase: SessionPhase): void {
    if (this.phase !== phase) {
      this.phase = phase;
      this.host.onChange();
    }
  }

  private after(name: TimerName, delayMs: number, act: () => void): void {
    this.clear(name);
    this[name] = setTimeout(
      this.guarded(() => {
        this[name] = null;
        act();
      }),
      delayMs,
    ).unref();
  }

  private clear(name: TimerName): void {
    const timer = this[name];
    if (timer) {
      clearTimeout(timer);
      this[name] = null;
    }
  }

  /** An exception escaping a timer or a packet ends the process, and with it all audio. */
  private guarded<Args extends unknown[]>(act: (...args: Args) => void) {
    return (...args: Args): void => {
      try {
        act(...args);
      } catch (cause) {
        log.error({ err: cause, ...this.channel }, 'an AI voice callback failed');
      }
    };
  }
}

function sameSetup(one: AiVoiceSetup, other: AiVoiceSetup): boolean {
  return (
    one.sourceChannelId === other.sourceChannelId &&
    one.targetLanguage === other.targetLanguage &&
    one.voice === other.voice
  );
}

/** Quiet counts only once the usual delay is over: before that, speech is still on its way. */
function hasFinished(opened: OpenSession, now: number): boolean {
  return now - Math.max(opened.spokeAt, opened.heardAt + USUAL_DELAY_MS) >= QUIET_MS;
}
