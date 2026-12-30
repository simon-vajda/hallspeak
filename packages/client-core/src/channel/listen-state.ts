import type { GuestVoiceState } from '@hallspeak/contract/socket';

export const HOLD_MS = 30_000;

/**
 * What makes a channel an AI voice, and what that voice is doing. Both are missing for an
 * interpreted channel and from a server that has no AI voices.
 */
export interface VoiceFacts {
  kind?: 'interpreted' | 'ai_voice';
  voice?: GuestVoiceState;
}

type VoiceGap = 'starting' | 'interrupted';

/** Why an AI voice on air is silent, when that is not its mute. */
function voiceGap({ kind, voice, live, muted }: VoiceFacts & BroadcastFacts): VoiceGap | null {
  return kind === 'ai_voice' && live && muted !== true ? (voice ?? null) : null;
}

interface BroadcastFacts {
  live: boolean;
  muted?: boolean | null;
}

export type ListenIntent = 'idle' | 'playing' | 'holding';

export interface ListenIntentState {
  intent: ListenIntent;
  holdDeadline: number | null;
}

/** True after this listener has asked for audio, whether or not samples have arrived yet. */
export function hasRequestedAudio(state: ListenIntentState): boolean {
  return state.intent !== 'idle';
}

export interface ListenConditions {
  live: boolean;
  closeReason?: 'ended' | 'dropped';
  linkConnected: boolean;
  /** Consumer was open before this producer-close snapshot arrived. */
  wasPlaying: boolean;
  now: number;
}

const IDLE_INTENT: ListenIntentState = { intent: 'idle', holdDeadline: null };
const PLAYING_INTENT: ListenIntentState = { intent: 'playing', holdDeadline: null };

/**
 * Reconciles external facts into playback intent. Hold time is an absolute deadline so a
 * backgrounded phone cannot pause it by throttling timers.
 */
export function reconcileListenIntent(
  state: ListenIntentState,
  conditions: ListenConditions,
): ListenIntentState {
  if (conditions.closeReason === 'ended') {
    return IDLE_INTENT;
  }
  // A dropped link is not a decision to stop listening. The intent outlives it so audio
  // resumes by itself once the socket is back, rather than making the guest press Listen
  // again for a channel that never stopped broadcasting.
  if (!conditions.linkConnected) {
    return state;
  }
  if (conditions.live) {
    return state.intent === 'holding' ? PLAYING_INTENT : state;
  }
  // A close seen on this connection always carries a reason. Offline without one is what a
  // reconnected guest reads when the interpreter, cut off by the same outage, is not back yet.
  const interrupted =
    conditions.closeReason === undefined ||
    (conditions.closeReason === 'dropped' && conditions.wasPlaying);
  if (state.intent === 'playing' && interrupted) {
    return { intent: 'holding', holdDeadline: conditions.now + HOLD_MS };
  }
  if (
    state.intent === 'holding' &&
    state.holdDeadline !== null &&
    conditions.now < state.holdDeadline
  ) {
    return state;
  }
  return IDLE_INTENT;
}

/** `waiting` is a request for an AI voice that is silent for now; pressing ends the request. */
export type ListenActionState = 'unavailable' | 'ready' | 'playing' | 'holding' | 'waiting';

export type ListenerMediaPlayAction = 'start' | 'resume' | 'ignore';

/** Lock-screen Play either starts a Consumer or resumes an interrupted media element. */
export function listenerMediaPlayAction(
  state: ListenActionState,
  elementPaused: boolean,
): ListenerMediaPlayAction {
  if (state === 'ready') {
    return 'start';
  }
  if ((state === 'playing' || state === 'waiting') && elementPaused) {
    return 'resume';
  }
  return 'ignore';
}

/** Target answers only whether this guest can hear or is hearing this channel. */
export function listenActionState(
  input: ListenIntentState &
    VoiceFacts & {
      live: boolean;
      muted?: boolean | null;
      isPlaying: boolean;
      linkConnected: boolean;
      now: number;
    },
): ListenActionState {
  if (!input.linkConnected) {
    return 'unavailable';
  }
  if (input.live) {
    if (input.intent !== 'idle' && voiceGap(input) !== null) {
      return 'waiting';
    }
    return input.intent !== 'idle' && input.isPlaying ? 'playing' : 'ready';
  }
  if (input.intent === 'holding' && input.holdDeadline !== null && input.now < input.holdDeadline) {
    return input.kind === 'ai_voice' ? 'waiting' : 'holding';
  }
  return 'unavailable';
}

export function playTargetLabel(state: ListenActionState): string {
  switch (state) {
    case 'unavailable':
    case 'ready':
      return 'Listen';
    case 'playing':
      return 'Pause';
    case 'holding':
      return 'Holding';
    case 'waiting':
      return 'Stop waiting';
  }
}

/** Rings mean audible samples, so a mute or a silent AI voice stops them, not the playback. */
export function showListenRings(
  isPlaying: boolean,
  muted: boolean | null,
  voice: GuestVoiceState = null,
): boolean {
  return isPlaying && muted !== true && voice === null;
}

export interface ListenBadgeInput extends VoiceFacts {
  /** A Producer exists on this channel. */
  live: boolean;
  /** Socket-authoritative Producer pause; null while an HTTP seed is reconciled. */
  muted: boolean | null;
  /** Unexpected Producer close is inside its bounded recovery window. */
  holding: boolean;
  linkConnected: boolean;
  /**
   * This guest has asked for audio. A starting voice is only news to them: shown to
   * everybody, it would announce the first listener.
   */
  requested?: boolean;
}

type ListenBadgeState =
  'offline' | 'on-air' | 'muted' | 'voice-starting' | 'voice-interrupted' | 'speaker-dropped-off';

/** Broadcast state only. Link is a truth gate: stale broadcast facts never outlive it. */
function listenBadgeState(input: ListenBadgeInput): ListenBadgeState {
  if (!input.linkConnected) {
    return 'offline';
  }
  if (input.live) {
    const gap = voiceGap(input);
    if (gap === 'interrupted') {
      return 'voice-interrupted';
    }
    if (gap === 'starting' && input.requested) {
      return 'voice-starting';
    }
    return input.muted === true ? 'muted' : 'on-air';
  }
  return input.holding ? 'speaker-dropped-off' : 'offline';
}

export function badgeLabel(input: ListenBadgeInput): string {
  switch (listenBadgeState(input)) {
    case 'offline':
      return 'Offline';
    case 'on-air':
      return 'On air';
    case 'muted':
      return 'On air · muted';
    case 'voice-starting':
      return 'On air · starting';
    case 'voice-interrupted':
      return 'Voice interrupted';
    case 'speaker-dropped-off':
      return 'Speaker dropped off';
  }
}

/** Dot follows Producer ownership, including a paused Producer, but not a broken AI voice. */
export function badgeHasLiveDot(input: ListenBadgeInput): boolean {
  const state = listenBadgeState(input);
  return state === 'on-air' || state === 'muted' || state === 'voice-starting';
}

export interface ListenNoteInput extends ListenBadgeInput {
  /** A resumed Consumer exists, not that the button was tapped. */
  isPlaying: boolean;
  closeReason?: 'ended' | 'dropped';
}

/** Supporting copy without adding a fifth badge state or claiming playback without a Producer. */
export function statusNote(input: ListenNoteInput): string | null {
  if (!input.linkConnected) {
    return 'Nothing to do — this picks itself back up.';
  }
  if (input.holding) {
    return 'Audio resumes by itself if they are straight back.';
  }
  if (input.kind === 'ai_voice') {
    return aiVoiceNote(input);
  }
  if (!input.live) {
    // Only the drop is worth a line: it explains something the guest just watched stop. A
    // channel that was never on air needs no caption, and printing one moved the screen.
    return input.closeReason === 'dropped'
      ? 'This channel starts on its own as soon as its interpreter is back.'
      : null;
  }
  if (input.muted === true) {
    return 'The interpreter is muted. Audio resumes automatically when they unmute.';
  }
  return input.isPlaying ? HEADPHONES_NOTE : null;
}

const HEADPHONES_NOTE = 'Headphones recommended, so the room stays quiet for everyone else.';

function aiVoiceNote(input: ListenNoteInput): string | null {
  if (!input.live) {
    return input.closeReason === 'dropped'
      ? 'This channel starts on its own as soon as the speaker is back.'
      : null;
  }
  if (input.muted === true) {
    return 'This channel is muted. Audio resumes automatically when it is unmuted.';
  }
  switch (listenBadgeState(input)) {
    case 'voice-interrupted':
      return input.requested
        ? 'The AI voice is interrupted. It comes back by itself, so there is nothing to press.'
        : 'You can press Listen now. Audio starts as soon as the voice is back.';
    case 'voice-starting':
      return 'The AI voice is starting. The first words can take a few seconds.';
    default:
      return input.isPlaying ? HEADPHONES_NOTE : null;
  }
}
