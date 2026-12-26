import type { AiTextUpdate } from '@hallspeak/contract/socket';
import { describe, expect, it } from 'vitest';
import { type AiTextState, applyAiText, interruptAiText, noAiText } from './ai-text';

type Words = [final: string, tail: string];

const update = (original: Words, translation: Words, stream = 1): AiTextUpdate => ({
  stream,
  original: { final: original[0], tail: original[1] },
  translation: { final: translation[0], tail: translation[1] },
  language: 'hu',
});
const read = (updates: AiTextUpdate[], from: AiTextState = noAiText) =>
  updates.reduce(applyAiText, from);

describe('applyAiText', () => {
  it('appends settled words and replaces the ones that may change', () => {
    const state = read([
      update(['', 'Ke'], ['', '']),
      update(['', 'Kedves'], ['', '']),
      update(['Kedves', ' test'], ['', 'Dear']),
      update(['', ' testvérek'], ['', 'Dear sis']),
      update([' testvérek', ''], ['Dear', ' brothers']),
      update(['', ','], ['', ' brothers and']),
      update([',', ' ma'], [' brothers and', ' sisters']),
      update(['', ' ma a'], [' sisters', ',']),
      update([' ma a', ' hit'], ['', ', today']),
      update([' hit', 'ről'], [', today', ' about']),
    ]);
    expect(state).toEqual({
      stream: 1,
      original: { settled: 'Kedves testvérek, ma a hit', tail: 'ről' },
      translation: { settled: 'Dear brothers and sisters, today', tail: ' about' },
      language: 'hu',
    });
  });

  it('starts a new line in both columns for a new stream, keeping what was open', () => {
    const state = read([
      update(['Egy', ' ket'], ['One', '']),
      update(['Három', ''], ['Three', ''], 2),
    ]);
    expect(state.original).toEqual({ settled: 'Egy ket\nHárom', tail: '' });
    expect(state.translation).toEqual({ settled: 'One\nThree', tail: '' });
  });

  it('does not begin with an empty line or stack them', () => {
    const state = read([
      update(['', 'a'], ['', '']),
      update(['', ''], ['', ''], 2),
      update(['Egy', ''], ['One', ''], 3),
    ]);
    expect(state.original.settled).toBe('a\nEgy');
    expect(state.translation.settled).toBe('One');
  });

  it('keeps the last known language', () => {
    const state = read([
      update(['a', ''], ['b', '']),
      { ...update(['c', ''], ['d', '']), language: null },
    ]);
    expect(state.language).toBe('hu');
  });
});

describe('interruptAiText', () => {
  it('keeps every word and separates what follows, even from the same stream number', () => {
    const interrupted = interruptAiText(read([update(['Egy', ' ket'], ['One', ' tw'])]));
    expect(interrupted).toMatchObject({
      original: { settled: 'Egy ket', tail: '' },
      translation: { settled: 'One tw', tail: '' },
    });
    expect(read([update(['Három', ''], ['Three', ''])], interrupted).original.settled).toBe(
      'Egy ket\nHárom',
    );
  });

  it('changes nothing when there is no text', () => {
    expect(interruptAiText(noAiText)).toBe(noAiText);
  });
});
