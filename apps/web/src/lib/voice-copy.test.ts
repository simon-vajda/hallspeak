import type { AnchoredVoice } from '@hallspeak/client-core/socket';
import type { VoiceCondition } from '@hallspeak/contract/socket';
import { describe, expect, it } from 'vitest';
import {
  type ControlFacts,
  controlBadge,
  controlMessage,
  endsListenIn,
  listenInBlocker,
  listenInCopy,
  sourceBadge,
  voiceTextCopy,
  voiceTextInvitation,
} from './voice-copy';

const SOURCE = 'Hungarian (original)';

const ON_AIR = [
  'voice_muted',
  'source_muted',
  'interrupted',
  'starting',
  'waiting',
  'speaking',
  'ready',
] as const;

const CONDITIONS: VoiceCondition[] = [
  ...ON_AIR.map((state) => ({ state })),
  { state: 'no_source' },
  { state: 'off_air' },
  { state: 'needs_admin', reason: 'no_key' },
  { state: 'needs_admin', reason: 'key_rejected' },
  { state: 'needs_admin', reason: 'no_credit' },
];

function voice(condition: VoiceCondition, patch: Partial<AnchoredVoice> = {}): AnchoredVoice {
  const offAir = condition.state === 'off_air' || condition.state === 'no_source';
  return {
    source:
      condition.state === 'no_source' ? null : { name: SOURCE, state: offAir ? 'off' : 'live' },
    targetLanguage: 'de',
    condition,
    muted: condition.state === 'voice_muted',
    onAirStartedAt: offAir ? null : 1_000,
    ...patch,
  };
}

function facts(condition: VoiceCondition, patch: Partial<ControlFacts> = {}): ControlFacts {
  return { voice: voice(condition), guests: 'open', listeners: 14, listeningIn: false, ...patch };
}

describe('controlBadge', () => {
  it.each([
    ['speaking', 'On air', true],
    ['ready', 'On air', true],
    ['waiting', 'On air', true],
    ['starting', 'On air · starting', true],
    ['voice_muted', 'On air · muted', true],
    ['source_muted', 'On air · muted', true],
    ['interrupted', 'Interrupted', false],
    ['off_air', 'Off air', false],
    ['no_source', 'Off air', false],
  ] as const)('reads %s as %s', (state, label, live) => {
    expect(controlBadge(voice({ state }))).toEqual({ label, live, showDot: true });
  });

  it('calls a voice interrupted by its key off air until it was on air', () => {
    const condition = { state: 'needs_admin', reason: 'no_key' } as const;
    expect(controlBadge(voice(condition)).label).toBe('Interrupted');
    expect(controlBadge(voice(condition, { onAirStartedAt: null })).label).toBe('Off air');
  });

  it('claims nothing without a connection', () => {
    expect(controlBadge(null)).toEqual({ label: 'Status unknown', live: false, showDot: false });
  });
});

describe('controlMessage', () => {
  it.each([
    ['speaking', 'plain', 'Translating and speaking'],
    ['ready', 'plain', 'Ready, but nobody is listening'],
    ['starting', 'plain', 'The voice is starting'],
    ['waiting', 'plain', 'The voice is ready'],
    ['voice_muted', 'plain', 'This voice is muted'],
    ['source_muted', 'plain', 'Hungarian (original) is muted'],
    ['off_air', 'plain', 'Waiting for Hungarian (original) to go on air'],
    ['interrupted', 'warn', 'Gemini is not answering'],
    ['no_source', 'destructive', 'The source channel was deleted'],
  ] as const)('describes %s', (state, tone, title) => {
    expect(controlMessage(facts({ state }))).toMatchObject({ tone, title });
  });

  it('names the source a waiting voice listens for', () => {
    expect(controlMessage(facts({ state: 'waiting' })).note).toBe(
      'It speaks as soon as somebody speaks on Hungarian (original).',
    );
  });

  it.each([
    ['no_key', 'No Gemini key is saved.'],
    ['key_rejected', 'Gemini rejected the key.'],
    ['no_credit', 'The Gemini account is out of credit.'],
  ] as const)('sends for the admin when there is %s', (reason, start) => {
    const message = controlMessage(facts({ state: 'needs_admin', reason }));
    expect(message).toMatchObject({ tone: 'destructive', title: 'Fetch the admin' });
    expect(message.note.startsWith(start)).toBe(true);
  });

  it('says who hears the voice only as far as it knows', () => {
    const note = (patch: Partial<ControlFacts>) =>
      controlMessage(facts({ state: 'speaking' }, patch)).note;
    expect(note({})).toBe('Guests hear the voice a little behind the speaker.');
    expect(note({ listeners: 0, listeningIn: true })).toBe(
      'Only you are hearing it. The voice stops when you do.',
    );
    expect(note({ listeners: undefined, listeningIn: true })).not.toContain('Only you');
    expect(note({ guests: 'hidden', listeners: 0 })).not.toMatch(/guests hear/i);
  });

  it('never tells a hidden channel what guests hear or are told', () => {
    for (const condition of CONDITIONS) {
      const { title, note } = controlMessage(facts(condition, { guests: 'hidden' }));
      expect(`${title} ${note}`).not.toMatch(/guests (hear|are told)|first guest/i);
    }
  });

  it('says the page is cut off, and not that the voice is', () => {
    const message = controlMessage(facts({ state: 'speaking' }, { voice: null }));
    expect(message.title).toBe('This page lost its connection');
    expect(message.note).toContain('The voice carries on without it.');
  });

  it('claims that somebody hears it only while the voice speaks', () => {
    for (const condition of CONDITIONS.filter(({ state }) => state !== 'speaking')) {
      const { title, note } = controlMessage(facts(condition));
      expect(`${title} ${note}`).not.toMatch(/hear the voice|hearing it/i);
    }
  });
});

describe('sourceBadge', () => {
  it('reads the source, and nothing without a connection', () => {
    const source = { name: SOURCE, state: 'muted' } as const;
    expect(sourceBadge(source, true)).toEqual({ label: 'Muted', live: true, showDot: true });
    expect(sourceBadge({ ...source, state: 'live' }, true).label).toBe('On air');
    expect(sourceBadge({ ...source, state: 'off' }, true)).toMatchObject({
      label: 'Off air',
      live: false,
    });
    expect(sourceBadge(source, false)).toEqual({ label: 'Unknown', live: false, showDot: false });
  });
});

describe('listening in', () => {
  it.each([
    ['off_air', 'Possible once the source is on air.'],
    ['no_source', 'Possible once the source is on air.'],
    ['voice_muted', 'There is nothing to hear while it is muted.'],
    ['source_muted', 'There is nothing to hear while it is muted.'],
    ['interrupted', 'Possible once the voice is back.'],
    ['speaking', null],
    ['starting', null],
    ['waiting', null],
    ['ready', null],
  ] as const)('is held back while %s: %s', (state, reason) => {
    expect(listenInBlocker(voice({ state }))).toBe(reason);
  });

  it('is held back without a connection or a working key', () => {
    expect(listenInBlocker(null)).toBe('Possible once this page is back.');
    expect(listenInBlocker(voice({ state: 'needs_admin', reason: 'no_key' }))).toBe(
      'Possible once the voice is back.',
    );
  });

  it('warns about the cost only when it would start the voice', () => {
    const note = (state: 'ready' | 'speaking') =>
      listenInCopy({ voice: voice({ state }), listening: false, receiving: false, failed: false })
        .note;
    expect(note('ready')).toContain('that time is charged');
    expect(note('speaking')).toBe('Only you hear this. Guests notice nothing.');
  });

  it('claims to play only what arrives', () => {
    const state = (condition: VoiceCondition, receiving: boolean) =>
      listenInCopy({ voice: voice(condition), listening: true, receiving, failed: false }).state;
    expect(state({ state: 'ready' }, false)).toBe('starting');
    expect(state({ state: 'speaking' }, false)).toBe('starting');
    expect(state({ state: 'starting' }, true)).toBe('starting');
    expect(state({ state: 'speaking' }, true)).toBe('playing');
    expect(state({ state: 'waiting' }, true)).toBe('playing');
    expect(state({ state: 'voice_muted' }, true)).toBe('silent');
  });

  it('says so when no audio can reach the page', () => {
    const copy = listenInCopy({
      voice: voice({ state: 'speaking' }),
      listening: true,
      receiving: false,
      failed: true,
    });
    expect(copy).toMatchObject({ state: 'silent', title: 'No audio reaches this page' });
  });

  it('goes on through a mute and an interruption, and ends with the broadcast', () => {
    expect(endsListenIn(voice({ state: 'voice_muted' }))).toBe(false);
    expect(endsListenIn(voice({ state: 'interrupted' }))).toBe(false);
    expect(endsListenIn(voice({ state: 'off_air' }))).toBe(true);
    expect(endsListenIn(voice({ state: 'no_source' }))).toBe(true);
    expect(endsListenIn(null)).toBe(true);
  });
});

describe('voiceTextCopy', () => {
  it('says that words need a listener', () => {
    expect(voiceTextCopy(voice({ state: 'ready' })).empty).toEqual({
      title: 'No words yet',
      note: 'The voice only runs while somebody listens. To check it now, listen in.',
    });
  });

  it('explains under the words why no more arrive', () => {
    expect(voiceTextCopy(voice({ state: 'source_muted' })).fault?.lead).toBe('Muted.');
    expect(voiceTextCopy(voice({ state: 'interrupted' })).fault?.lead).toBe(
      'Gemini is not answering.',
    );
    expect(voiceTextCopy(null).fault?.lead).toBe('This page lost its connection.');
    expect(voiceTextCopy(voice({ state: 'speaking' })).fault).toBeNull();
  });

  it('names the language it would show', () => {
    expect(voiceTextInvitation('de')).toBe('The German words, as the voice speaks them.');
    expect(voiceTextInvitation(undefined)).toBe('The words, as the voice speaks them.');
  });
});
