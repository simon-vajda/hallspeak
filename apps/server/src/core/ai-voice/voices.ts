import type { GuestVoiceState, VoiceCondition } from '@hallspeak/contract/socket';
import type { Db } from '../../db/client';
import type { ChannelRow } from '../../db/schema';
import { logger } from '../../lib/log';
import {
  type AiVoiceSetup,
  aiVoiceSetup,
  getChannelById,
  listAiVoiceChannels,
  setVoiceMuted,
} from '../channels.service';
import { getEventById } from '../events.service';
import { channelStatus } from '../media';
import { type Notification, notifications } from '../notifications';
import { SLOW_RETRY_MS } from '../provider-retry';
import { setVoiceStart, voiceStartedAt } from './on-air';
import type { AiVoiceProvider, VoiceProviderId, VoiceSession } from './provider';
import {
  controlState,
  guestVoiceState,
  type KeyProblem,
  type SourceState,
  type VoiceFacts,
} from './state';
import { Voice, type VoiceChannel, type VoiceHost } from './voice';

const log = logger('ai-voice');

/** As long as a guest's page waits for a dropped channel, so both see one broadcast. */
export const SAME_BROADCAST_MS = 30_000;

export interface VoiceStatus {
  control: VoiceCondition;
  guest: GuestVoiceState;
  source: SourceState;
  muted: boolean;
}

export interface AiVoicesOptions {
  db: Db;
  key: () => { provider: VoiceProviderId; apiKey: string } | null;
  providers: Record<VoiceProviderId, AiVoiceProvider>;
}

/**
 * Keeps every AI voice channel on air exactly while its source is.
 *
 * Nothing starts or stops a voice directly. Whatever changes, one step reads the current
 * state and applies the difference, so reconnects, handovers and admin edits may arrive in
 * any order. The step runs after the change that asked for it is complete: an admin route
 * closes a channel's producer first and writes the reason to the database second.
 */
export class AiVoices {
  private readonly voices = new Map<number, Voice>();
  /** Off air because the source dropped, and when: a quick return continues the broadcast. */
  private readonly dropped = new Map<number, { startedAt: number; at: number }>();
  /** How each source last went off air. */
  private readonly sourceEnds = new Map<number, 'ended' | 'dropped'>();
  /** What was last told about each channel, so that nothing is told twice. */
  private readonly told = new Map<number, { status: string; guest: GuestVoiceState }>();

  /** One key serves every voice, so what one finds out about it holds for all. */
  private problem: KeyProblem | null = null;
  private problemAt = 0;
  private wokenAt = 0;
  private probe: VoiceSession | null = null;
  private probeTimer: NodeJS.Timeout | null = null;

  private scheduled = false;
  private closed = false;
  private readonly unsubscribe: () => void;

  constructor(private readonly options: AiVoicesOptions) {
    this.unsubscribe = notifications.subscribe((notification) => this.observe(notification));
    this.schedule();
  }

  setMuted(channelId: number, muted: boolean): void {
    setVoiceMuted(this.options.db, channelId, muted);
    this.schedule();
  }

  /** Undefined for a channel that has no AI voice. */
  status(channelId: number): VoiceStatus | undefined {
    const channel = getChannelById(this.options.db, channelId);
    return channel?.kind === 'ai_voice' ? this.statusOf(channel) : undefined;
  }

  close(): void {
    this.closed = true;
    this.unsubscribe();
    this.stopProbe();
    for (const [channelId, voice] of this.voices) {
      voice.close('dropped');
      setVoiceStart(channelId, null);
    }
    this.voices.clear();
  }

  private observe(notification: Notification): void {
    switch (notification.type) {
      case 'producer-closed':
        this.sourceEnds.set(notification.channelId, notification.reason);
        this.schedule();
        return;
      case 'producer-opened':
      case 'producer-paused':
      case 'producer-resumed':
      case 'voice-demand-changed':
      case 'channels-changed':
        this.schedule();
        return;
      case 'ai-voice-key-changed':
        this.stopProbe();
        this.problem = null;
        for (const voice of this.voices.values()) {
          voice.restart();
        }
        this.schedule();
        return;
      default:
        return;
    }
  }

  private schedule(): void {
    if (this.scheduled || this.closed) {
      return;
    }
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      if (!this.closed) {
        this.reconcile();
      }
    });
  }

  /** Guarded, because an exception escaping a microtask ends the process. */
  private reconcile(): void {
    try {
      const channels = listAiVoiceChannels(this.options.db);
      const known = new Set(channels.map((channel) => channel.id));
      for (const channelId of [...this.voices.keys(), ...this.told.keys()]) {
        if (!known.has(channelId)) {
          this.takeOffAir(channelId, 'ended');
          this.dropped.delete(channelId);
          this.told.delete(channelId);
        }
      }
      for (const channel of channels) {
        this.apply(channel);
      }
      this.checkProblem();
      for (const channel of channels) {
        this.tell(channel);
      }
    } catch (cause) {
      log.error({ err: cause }, 'could not update the AI voices');
    }
  }

  private apply(channel: ChannelRow): void {
    if (!channel.enabled) {
      this.takeOffAir(channel.id, 'ended');
      return;
    }
    const setup = aiVoiceSetup(channel);
    if (!setup) {
      return;
    }
    const source = this.sourceState(channel, setup);
    let voice = this.voices.get(channel.id);
    if (!voice) {
      if (source !== 'live' && source !== 'muted') {
        return;
      }
      voice = this.putOnAir(channel);
    }
    const sourceEnd =
      (setup.sourceChannelId !== null && this.sourceEnds.get(setup.sourceChannelId)) || 'ended';
    voice.update({
      setup,
      source,
      sourceEnd,
      muted: channel.voiceMuted,
      hasKey: this.options.key() !== null,
    });
    if (!voice.onAir) {
      this.takeOffAir(channel.id, source === 'missing' ? 'ended' : sourceEnd);
    }
  }

  private putOnAir(channel: ChannelRow): Voice {
    const { id: channelId, eventId, slug } = channel;
    const voice = new Voice({ eventId, channelId, slug }, this.hostFor({ eventId, channelId }));
    this.voices.set(channelId, voice);
    const now = Date.now();
    const before = this.dropped.get(channelId);
    this.dropped.delete(channelId);
    const startedAt = before && now - before.at <= SAME_BROADCAST_MS ? before.startedAt : now;
    setVoiceStart(channelId, startedAt);
    return voice;
  }

  private takeOffAir(channelId: number, reason: 'ended' | 'dropped'): void {
    const voice = this.voices.get(channelId);
    if (!voice) {
      return;
    }
    voice.close(reason);
    this.voices.delete(channelId);
    const startedAt = voiceStartedAt(channelId);
    setVoiceStart(channelId, null);
    if (reason === 'dropped' && startedAt !== undefined) {
      this.dropped.set(channelId, { startedAt, at: Date.now() });
    }
  }

  private hostFor(channel: { eventId: number; channelId: number }): VoiceHost {
    return {
      openSession: (voice, setup, callbacks) => this.openSession(voice, setup, callbacks),
      onWords: (stream, words) =>
        notifications.publish({ type: 'voice-words', ...channel, update: { stream, ...words } }),
      onProblem: (problem) => this.setProblem(problem),
      onChange: () => this.schedule(),
    };
  }

  private openSession(
    channel: Pick<VoiceChannel, 'eventId'>,
    setup: AiVoiceSetup,
    callbacks: Parameters<VoiceHost['openSession']>[2],
  ): VoiceSession {
    const key = this.options.key();
    if (!key) {
      throw new Error('no key for AI voices');
    }
    return this.options.providers[key.provider].openSession({
      apiKey: key.apiKey,
      targetLanguage: setup.targetLanguage,
      voice: setup.voice,
      context: getEventById(this.options.db, channel.eventId)?.aiTextContext ?? null,
      ...callbacks,
    });
  }

  private sourceState(channel: ChannelRow, setup: AiVoiceSetup): SourceState {
    const { sourceChannelId } = setup;
    const source =
      sourceChannelId === null ? undefined : getChannelById(this.options.db, sourceChannelId);
    if (!source) {
      return 'missing';
    }
    const { online, muted } = channelStatus(channel.eventId, source.id);
    if (!source.enabled || !online) {
      return 'off';
    }
    return muted ? 'muted' : 'live';
  }

  // --- a key the provider refuses ---------------------------------------------

  private setProblem(problem: KeyProblem | null): void {
    if (problem) {
      this.problemAt = Date.now();
    }
    if (this.problem === problem) {
      return;
    }
    this.problem = problem;
    if (!problem) {
      this.stopProbe();
      // A provider may accept a session and refuse it only afterwards. Without a limit the
      // voices would then go on waking each other.
      if (Date.now() - this.wokenAt >= SLOW_RETRY_MS) {
        this.wokenAt = Date.now();
        for (const voice of this.voices.values()) {
          voice.retryNow();
        }
      }
    }
    this.schedule();
  }

  /**
   * Listen in is disabled while the key is refused, so on a channel without guests nothing
   * would ever find out that it works again. Setting a session up and closing it does, and
   * sends no sound.
   */
  private checkProblem(): void {
    if (!this.problem || this.probe || this.probeTimer || !this.voiceToProbe()) {
      return;
    }
    const delayMs = Math.max(0, this.problemAt + SLOW_RETRY_MS - Date.now());
    this.probeTimer = setTimeout(() => {
      this.probeTimer = null;
      this.startProbe();
    }, delayMs).unref();
  }

  /** None while a voice with an audience is trying by itself. */
  private voiceToProbe(): number | undefined {
    const voices = [...this.voices];
    return voices.some(([, voice]) => voice.trying) ? undefined : voices[0]?.[0];
  }

  private startProbe(): void {
    try {
      const channelId = this.voiceToProbe();
      const channel = channelId === undefined ? null : getChannelById(this.options.db, channelId);
      const setup = channel && aiVoiceSetup(channel);
      if (!channel || !setup || !this.options.key()) {
        return;
      }
      const ended = (problem: KeyProblem | null) => {
        this.stopProbe();
        this.setProblem(problem);
        this.schedule();
      };
      this.probe = this.openSession(channel, setup, {
        onReady: () => ended(null),
        onSound: () => {},
        onWords: () => {},
        onExpiring: () => {},
        onFailure: (failure) =>
          ended(failure === 'key_rejected' || failure === 'no_credit' ? failure : this.problem),
      });
    } catch (cause) {
      log.error({ err: cause }, 'could not check the key for AI voices');
    }
  }

  private stopProbe(): void {
    if (this.probeTimer) {
      clearTimeout(this.probeTimer);
      this.probeTimer = null;
    }
    this.probe?.close();
    this.probe = null;
  }

  // --- what is told -----------------------------------------------------------

  private statusOf(channel: ChannelRow): VoiceStatus {
    const setup = aiVoiceSetup(channel);
    const source = setup && channel.enabled ? this.sourceState(channel, setup) : 'off';
    const voice = this.voices.get(channel.id);
    const facts: VoiceFacts = {
      source,
      finishing: voice?.finishing ?? false,
      muted: channel.voiceMuted,
      hasKey: this.options.key() !== null,
      problem: this.problem,
      phase: voice?.phase ?? 'idle',
    };
    return {
      control: controlState(facts),
      guest: guestVoiceState(facts),
      source,
      muted: facts.muted,
    };
  }

  private tell(channel: ChannelRow): void {
    const current = this.statusOf(channel);
    const { guest } = current;
    const status = JSON.stringify(current);
    const before = this.told.get(channel.id);
    this.told.set(channel.id, { status, guest });
    if (before && before.status !== status) {
      const { eventId, id: channelId } = channel;
      const forGuests = before.guest !== guest;
      notifications.publish({ type: 'voice-changed', eventId, channelId, forGuests });
    }
  }
}
