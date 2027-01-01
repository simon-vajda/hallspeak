import { describe, expect, it } from 'vitest';
import { controlState, guestVoiceState, type VoiceFacts } from './state';

const facts = (changes: Partial<VoiceFacts> = {}): VoiceFacts => ({
  source: 'live',
  finishing: false,
  muted: false,
  hasKey: true,
  problem: null,
  phase: 'idle',
  ...changes,
});

describe('what each state looks like', () => {
  it.each<[string, Partial<VoiceFacts>, object, ReturnType<typeof guestVoiceState>]>([
    ['off air', { source: 'off' }, { state: 'off_air' }, null],
    ['ready', {}, { state: 'ready' }, null],
    ['starting', { phase: 'starting' }, { state: 'starting' }, 'starting'],
    ['waiting for speech', { phase: 'waiting' }, { state: 'waiting' }, null],
    ['speaking', { phase: 'speaking' }, { state: 'speaking' }, null],
    ['source muted', { source: 'muted' }, { state: 'source_muted' }, null],
    ['voice muted', { muted: true, phase: 'speaking' }, { state: 'voice_muted' }, null],
    ['interrupted', { phase: 'interrupted' }, { state: 'interrupted' }, 'interrupted'],
    ['no key', { hasKey: false }, { state: 'needs_admin', reason: 'no_key' }, 'interrupted'],
    [
      'rejected key',
      { problem: 'key_rejected', phase: 'interrupted' },
      { state: 'needs_admin', reason: 'key_rejected' },
      'interrupted',
    ],
    [
      'no credit, with nobody listening',
      { problem: 'no_credit' },
      { state: 'needs_admin', reason: 'no_credit' },
      'interrupted',
    ],
    ['no source', { source: 'missing', hasKey: false }, { state: 'no_source' }, null],
  ])('%s', (_, changes, control, guest) => {
    expect(controlState(facts(changes))).toEqual(control);
    expect(guestVoiceState(facts(changes))).toBe(guest);
  });
});

describe('which state wins', () => {
  it('names a missing key before the event starts, and only to control pages', () => {
    const waiting = facts({ source: 'off', hasKey: false });

    expect(controlState(waiting)).toEqual({ state: 'needs_admin', reason: 'no_key' });
    expect(guestVoiceState(waiting)).toBeNull();
  });

  it('puts the operator’s mute before the source’s, and either before a failure', () => {
    const both = facts({ source: 'muted', muted: true, phase: 'interrupted' });

    expect(controlState(both)).toEqual({ state: 'voice_muted' });
    expect(controlState({ ...both, muted: false })).toEqual({ state: 'source_muted' });
    expect(guestVoiceState(both)).toBeNull();
    expect(guestVoiceState({ ...both, muted: false })).toBeNull();
  });

  it('shows nothing of a source that stopped while its last sentence is spoken', () => {
    const finishing = facts({ source: 'off', finishing: true, phase: 'speaking' });

    expect(controlState(finishing)).toEqual({ state: 'speaking' });
  });

  it('believes a session that is up over a problem another one had', () => {
    expect(controlState(facts({ problem: 'no_credit', phase: 'speaking' }))).toEqual({
      state: 'speaking',
    });
  });
});
