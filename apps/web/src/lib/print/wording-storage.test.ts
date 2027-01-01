import { describe, expect, it } from 'vitest';
import {
  changeWording,
  NO_WORDING,
  parseStoredWording,
  serializeWording,
  wordingFor,
} from './wording-storage';

const reload = (stored: typeof NO_WORDING) => parseStoredWording(serializeWording(stored));

describe('stored wording', () => {
  it('keeps the wording of one channel away from another and from the general set', () => {
    const stored = reload(
      changeWording(NO_WORDING, { channel: 'Floor audio', field: 'headline', value: 'Hear it' }),
    );

    expect(wordingFor(stored, 'Floor audio')).toEqual({ headline: 'Hear it' });
    expect(wordingFor(stored, 'English')).toEqual({});
    expect(wordingFor(stored, null)).toEqual({});
  });

  it('keeps a cleared text cleared, and forgets one put back', () => {
    const cleared = reload(
      changeWording(NO_WORDING, { channel: null, field: 'appText', value: '' }),
    );
    expect(wordingFor(cleared, null)).toEqual({ appText: '' });

    const back = changeWording(cleared, { channel: null, field: 'appText', value: undefined });
    expect(JSON.parse(serializeWording(back))).toEqual({ general: {}, channels: {} });
  });

  it('forgets a channel with nothing left to say', () => {
    const one = changeWording(NO_WORDING, { channel: 'English', field: 'headline', value: 'A' });
    const none = changeWording(one, { channel: 'English', field: 'headline', value: undefined });

    expect(none.channels.size).toBe(0);
  });

  it('treats a channel named __proto__ like any other', () => {
    const stored = reload(
      changeWording(
        changeWording(NO_WORDING, { channel: '__proto__', field: 'headline', value: 'A' }),
        { channel: null, field: 'headline', value: 'B' },
      ),
    );

    expect(wordingFor(stored, '__proto__')).toEqual({ headline: 'A' });
    expect(wordingFor(stored, 'constructor')).toEqual({});
    expect(wordingFor(stored, null)).toEqual({ headline: 'B' });
  });
});

describe('parseStoredWording', () => {
  it('loads wording saved before there was a mark, and keeps a mark saved since', () => {
    const before = parseStoredWording('{"general":{"headline":"Kept"},"channels":{}}');
    expect(before.general).toEqual({ headline: 'Kept' });

    const since = changeWording(before, { channel: null, field: 'aiMark', value: 'MI-hang' });
    expect(reload(since).general).toEqual({ headline: 'Kept', aiMark: 'MI-hang' });
  });

  it.each([null, '{', '[]', '"text"', 'null', '{"general":[],"channels":3}'])(
    'reads %s as nothing saved',
    (raw) => {
      expect(parseStoredWording(raw)).toEqual(NO_WORDING);
    },
  );

  it('drops a wrong type, an unknown field and event data without losing the rest', () => {
    const stored = parseStoredWording(
      JSON.stringify({
        general: { headline: 3, subheading: 'Kept', eventName: 'Sunday', colour: 'red' },
        channels: { English: { headline: 'Kept too', languages: ['English'] }, Deutsch: 7 },
      }),
    );

    expect(stored.general).toEqual({ subheading: 'Kept' });
    expect(wordingFor(stored, 'English')).toEqual({ headline: 'Kept too' });
    expect(wordingFor(stored, 'Deutsch')).toEqual({});
  });
});
