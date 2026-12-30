/** `missing` is a source whose channel was deleted; a disabled one is simply off air. */
export type SourceState = 'missing' | 'off' | 'live' | 'muted';

/**
 * `waiting` is a session that is up and has heard no words yet, `idle` the absence of one:
 * nobody is listening, or the voice is muted.
 */
export type SessionPhase = 'idle' | 'starting' | 'waiting' | 'speaking' | 'interrupted';

/** What only an admin can put right at the provider. */
export type KeyProblem = 'key_rejected' | 'no_credit';

export interface VoiceFacts {
  source: SourceState;
  /** The source stopped, and the voice is still saying what the speaker had said by then. */
  finishing: boolean;
  /** The operator's own mute. */
  muted: boolean;
  hasKey: boolean;
  problem: KeyProblem | null;
  phase: SessionPhase;
}

/** What a control page is told; the first that applies, in this order. */
export type ControlState =
  | { state: 'no_source' }
  | { state: 'needs_admin'; reason: 'no_key' | KeyProblem }
  | { state: 'off_air' }
  | { state: 'voice_muted' }
  | { state: 'source_muted' }
  | { state: 'interrupted' }
  | { state: 'starting' }
  | { state: 'waiting' }
  | { state: 'speaking' }
  | { state: 'ready' };

/** What guests are told about a voice beyond being on air and muted. */
export type GuestVoiceState = 'starting' | 'interrupted' | null;

/** A session that is up proves the key, whatever another one was told. */
function adminReason({ hasKey, problem, phase }: VoiceFacts): 'no_key' | KeyProblem | null {
  if (!hasKey) {
    return 'no_key';
  }
  return phase === 'waiting' || phase === 'speaking' ? null : problem;
}

export function controlState(facts: VoiceFacts): ControlState {
  if (facts.source === 'missing') {
    return { state: 'no_source' };
  }
  // Ahead of `off_air`, so that a missing key is noticed before the event starts.
  const reason = adminReason(facts);
  if (reason) {
    return { state: 'needs_admin', reason };
  }
  if (facts.source === 'off' && !facts.finishing) {
    return { state: 'off_air' };
  }
  if (facts.muted) {
    return { state: 'voice_muted' };
  }
  if (facts.source === 'muted') {
    return { state: 'source_muted' };
  }
  return { state: facts.phase === 'idle' ? 'ready' : facts.phase };
}

/**
 * Guests learn neither the cause of a failure nor that nobody is listening: the first is not
 * theirs to solve, and the second would be a count.
 */
export function guestVoiceState(facts: VoiceFacts): GuestVoiceState {
  const carried = facts.source === 'live' || (facts.source === 'off' && facts.finishing);
  if (!carried || facts.muted) {
    return null;
  }
  if (adminReason(facts) || facts.phase === 'interrupted') {
    return 'interrupted';
  }
  return facts.phase === 'starting' ? 'starting' : null;
}
