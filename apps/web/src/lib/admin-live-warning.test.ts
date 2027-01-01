import { describe, expect, it } from 'vitest';
import {
  channelLiveWarning,
  disableConfirmation,
  eventLiveWarning,
  LIVENESS_UNKNOWN,
} from './admin-live-warning';

describe('channelLiveWarning', () => {
  it('warns about a channel that is on air', () => {
    const warning = channelLiveWarning({
      kind: 'interpreted',
      enabled: true,
      broadcast: { state: 'on-air', listeners: 4, muted: false, voiceProblem: null },
    });

    expect(warning).toContain('on air');
  });

  it('warns whether or not anybody is listening yet, because the interpreter is still there', () => {
    expect(
      channelLiveWarning({
        kind: 'interpreted',
        enabled: true,
        broadcast: { state: 'on-air', listeners: 0, muted: false, voiceProblem: null },
      }),
    ).toBeDefined();
  });

  it('says nothing about an idle channel', () => {
    expect(
      channelLiveWarning({ kind: 'interpreted', enabled: true, broadcast: { state: 'offline' } }),
    ).toBeUndefined();
  });

  it('says nothing while the poll is withheld, rather than guessing either way', () => {
    expect(
      channelLiveWarning({ kind: 'interpreted', enabled: true, broadcast: { state: 'withheld' } }),
    ).toBeUndefined();
  });

  it('says nothing about a disabled channel, whose leftover producer has no audience', () => {
    expect(
      channelLiveWarning({
        kind: 'interpreted',
        enabled: false,
        broadcast: { state: 'on-air', listeners: 4, muted: false, voiceProblem: null },
      }),
    ).toBeUndefined();
  });
});

describe('channelLiveWarning for an AI voice', () => {
  const warning = (listeners: number) =>
    channelLiveWarning({
      kind: 'ai_voice',
      enabled: true,
      broadcast: { state: 'on-air', listeners, muted: false, voiceProblem: null },
    });

  it('names its guests, and never an interpreter', () => {
    expect(warning(14)).toBe('This AI voice is on air, and 14 guests are listening.');
    expect(warning(1)).toBe('This AI voice is on air, and 1 guest is listening.');
    expect(warning(0)).toBe('This AI voice is on air. Nobody is listening.');
  });
});

describe('eventLiveWarning', () => {
  it('names the one live channel among several', () => {
    expect(eventLiveWarning({ enabled: true, onAir: 1, liveKnown: true })).toBe(
      '1 channel of this event is on air right now.',
    );
  });

  it('agrees with a plural count', () => {
    expect(eventLiveWarning({ enabled: true, onAir: 3, liveKnown: true })).toBe(
      '3 channels of this event are on air right now.',
    );
  });

  it('says nothing when no channel is on air', () => {
    expect(eventLiveWarning({ enabled: true, onAir: 0, liveKnown: true })).toBeUndefined();
  });

  it('says nothing while the poll is withheld', () => {
    expect(eventLiveWarning({ enabled: true, onAir: 2, liveKnown: false })).toBeUndefined();
  });

  it('says nothing about a disabled event carrying a stale live entry', () => {
    expect(eventLiveWarning({ enabled: false, onAir: 2, liveKnown: true })).toBeUndefined();
  });
});

describe('disableConfirmation', () => {
  it('warns about a confirmed live target, in the destructive tone', () => {
    expect(disableConfirmation({ warning: 'An interpreter is on air.', liveKnown: true })).toEqual({
      tone: 'live',
      message: 'An interpreter is on air.',
    });
  });

  it('asks nothing about an idle target under a healthy poll, so it stays one press', () => {
    expect(disableConfirmation({ warning: undefined, liveKnown: true })).toBeNull();
  });

  it('reports the gap when the poll cannot say, rather than acting as though it were idle', () => {
    // The row beside this switch already shows a dash; the switch must not behave as though
    // it knows what the row admits it does not.
    expect(disableConfirmation({ warning: undefined, liveKnown: false })).toEqual({
      tone: 'unknown',
      message: LIVENESS_UNKNOWN,
    });
  });

  it('never dresses an unknown reading as a confirmed broadcast', () => {
    const notice = disableConfirmation({ warning: undefined, liveKnown: false });

    expect(notice?.tone).not.toBe('live');
  });
});
