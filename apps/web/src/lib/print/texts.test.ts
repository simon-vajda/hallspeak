import { describe, expect, it } from 'vitest';
import {
  fillAddress,
  mentionsAddress,
  originalTexts,
  type PrintableEvent,
  printedLanguages,
  resolveTexts,
  sameText,
  wordingChannel,
} from './texts';

type Channel = [name: string, enabled?: boolean, hidden?: boolean];

function event(...channels: Channel[]): PrintableEvent {
  return {
    name: 'Sunday Service',
    description: null,
    channels: channels.map(([name, enabled = true, hidden = false]) => ({ name, enabled, hidden })),
  };
}

const flat = (text: string) => text.replace(/\s+/g, ' ');

describe('wording', () => {
  it('names the only enabled channel', () => {
    const texts = originalTexts(event(['Floor audio'], ['Deutsch', false]));

    expect(flat(texts.headline)).toBe('Listen in Floor audio');
    expect(texts.subheading).toContain('Floor audio');
    expect(texts.languages).toEqual(['Floor audio']);
  });

  it('stays general for several channels and for none', () => {
    expect(wordingChannel(event(['English'], ['Deutsch']))).toBeNull();
    expect(flat(originalTexts(event(['English'], ['Deutsch'])).headline)).toBe(
      'Listen in your language',
    );

    const none = originalTexts(event(['English', false]));
    expect(flat(none.headline)).toBe('Listen in your language');
    expect(none.languages).toEqual([]);
  });

  it('leaves out a disabled channel', () => {
    expect(originalTexts(event(['English'], ['Deutsch', false], ['Español'])).languages).toEqual([
      'English',
      'Español',
    ]);
  });

  it('prints nothing about a hidden channel', () => {
    const texts = originalTexts(event(['Original', true, true], ['English']));

    expect(texts.languages).toEqual(['English']);
    expect(flat(texts.headline)).toBe('Listen in English');
    expect(JSON.stringify(texts)).not.toContain('Original');
  });

  it('keeps the general wording when a language is left out of one printout', () => {
    const twoChannels = event(['English'], ['Deutsch']);
    const texts = resolveTexts(twoChannels, {}, { languages: ['English'] });

    expect(texts.languages).toEqual(['English']);
    expect(texts.headline).toBe(originalTexts(twoChannels).headline);
  });
});

describe('resolveTexts', () => {
  it('puts saved wording and edits over the event, and keeps an emptied text empty', () => {
    const texts = resolveTexts(
      event(['English'], ['Deutsch']),
      { headline: '' },
      { eventName: 'X' },
    );

    expect(texts.headline).toBe('');
    expect(texts.eventName).toBe('X');
    expect(texts.description).toBe('');
  });
});

describe('sameText', () => {
  it('compares language lists by value', () => {
    expect(sameText(['a', 'b'], ['a', 'b'])).toBe(true);
    expect(sameText(['a', 'b'], ['b', 'a'])).toBe(false);
    expect(sameText(['a'], ['a', ''])).toBe(false);
  });
});

describe('printedLanguages', () => {
  it('drops blank entries', () => {
    expect(printedLanguages([' English ', '', '  '])).toEqual(['English']);
  });
});

describe('the address', () => {
  it('is filled in everywhere it is mentioned', () => {
    expect(fillAddress('{address} or {address}', 'a.org')).toBe('a.org or a.org');
  });

  it('is reported when missing', () => {
    expect(mentionsAddress('Open {address}')).toBe(true);
    expect(mentionsAddress('Open address')).toBe(false);
  });
});
