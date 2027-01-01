import { describe, expect, it } from 'vitest';
import {
  editableFields,
  fillAddress,
  mentionsAddress,
  originalTexts,
  type PrintableEvent,
  type PrintLanguage,
  printedLanguages,
  resolveTexts,
  sameText,
  wordingChannel,
} from './texts';

type Channel = [name: string, enabled?: boolean, hidden?: boolean];

const named = (...names: string[]) => names.map((name) => ({ name, aiVoice: false }));

function event(...channels: Channel[]): PrintableEvent {
  return {
    name: 'Sunday Service',
    description: null,
    channels: channels.map(([name, enabled = true, hidden = false]) => ({
      name,
      enabled,
      hidden,
      kind: 'interpreted',
    })),
  };
}

function aiEvent(interpreted: string[], aiVoices: string[]): PrintableEvent {
  const { channels, ...rest } = event(...interpreted.map((name): Channel => [name]));
  return {
    ...rest,
    channels: [
      ...channels,
      ...aiVoices.map((name) => ({
        name,
        enabled: true,
        hidden: false,
        kind: 'ai_voice' as const,
      })),
    ],
  };
}

const flat = (text: string) => text.replace(/\s+/g, ' ');

describe('wording', () => {
  it('names the only enabled channel', () => {
    const texts = originalTexts(event(['Floor audio'], ['Deutsch', false]));

    expect(flat(texts.headline)).toBe('Listen in Floor audio');
    expect(texts.subheading).toContain('Floor audio');
    expect(texts.languages).toEqual(named('Floor audio'));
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
    expect(originalTexts(event(['English'], ['Deutsch', false], ['Español'])).languages).toEqual(
      named('English', 'Español'),
    );
  });

  it('prints nothing about a hidden channel', () => {
    const texts = originalTexts(event(['Original', true, true], ['English']));

    expect(texts.languages).toEqual(named('English'));
    expect(flat(texts.headline)).toBe('Listen in English');
    expect(JSON.stringify(texts)).not.toContain('Original');
  });

  it('keeps the general wording when a language is left out of one printout', () => {
    const twoChannels = event(['English'], ['Deutsch']);
    const texts = resolveTexts(twoChannels, {}, { languages: named('English') });

    expect(texts.languages).toEqual(named('English'));
    expect(texts.headline).toBe(originalTexts(twoChannels).headline);
  });
});

describe('wording for AI voices', () => {
  it('marks only the AI voices and promises no interpreter to choose', () => {
    const texts = originalTexts(aiEvent(['English'], ['German']));

    expect(texts.languages).toEqual([
      { name: 'English', aiVoice: false },
      { name: 'German', aiVoice: true },
    ]);
    expect(texts.subheading).toBe('Live interpretation of this event, on your phone');
    expect(`${texts.scanText} ${texts.cardTitle}`).not.toMatch(/interpret/i);
  });

  it('never speaks of interpretation where there is none', () => {
    for (const voices of [['German'], ['German', 'Polish']]) {
      const { eventName, languages, ...texts } = originalTexts(aiEvent([], voices));
      expect(Object.values(texts).join(' ')).not.toMatch(/interpret/i);
    }
  });

  it('says that the only channel is an AI voice, even over wording saved for an interpreter', () => {
    const texts = originalTexts(aiEvent([], ['German']));
    expect(flat(texts.headline)).toBe('Listen in German');
    expect(texts.subheading).toBe('Spoken in German by an AI voice, on your phone');

    expect(wordingChannel(aiEvent([], ['German']))).not.toBe(wordingChannel(event(['German'])));
  });

  it('offers the mark only where it is printed', () => {
    const fields = (languages: PrintLanguage[]) => editableFields('cards', languages);
    const german = { name: 'German', aiVoice: true };

    expect(fields([...named('English'), german]).slice(2, 4)).toEqual(['languages', 'aiMark']);
    expect(fields([german])).not.toContain('aiMark');
    expect(fields([german, ...named(' ')])).not.toContain('aiMark');
    expect(fields(named('English', 'Spanish'))).not.toContain('aiMark');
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
    expect(sameText(named('a', 'b'), named('a', 'b'))).toBe(true);
    expect(sameText(named('a', 'b'), named('b', 'a'))).toBe(false);
    expect(sameText(named('a'), named('a', ''))).toBe(false);
  });
});

describe('printedLanguages', () => {
  it('drops blank entries', () => {
    expect(printedLanguages(named(' English ', '', '  '))).toEqual(named('English'));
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
