import { describe, expect, it } from 'vitest';
import { STACKS } from './boxes';
import { countCuts, type FittedPage, fitPage, type PrintMetrics } from './fit';
import { originalTexts, PRINT_TEMPLATES, type PrintTexts } from './texts';

const METRICS: PrintMetrics = {
  width: (text) => text.length * 0.5,
  ascent: () => 1,
  missing: (text) => [...new Set(text.match(/\p{Script=Arabic}/gu) ?? [])],
};

const TEXTS = originalTexts({
  name: 'Sunday Service',
  description: 'Coffee afterwards.',
  channels: ['English', 'Deutsch', 'Español'].map((name) => ({
    name,
    enabled: true,
    hidden: false,
    kind: 'interpreted' as const,
  })),
});

function pageOf(template: (typeof PRINT_TEMPLATES)[number], changes: Partial<PrintTexts> = {}) {
  return fitPage(template, { ...TEXTS, ...changes }, 'listen.example.org', METRICS);
}

const named = (...names: string[]) => names.map((name) => ({ name, aiVoice: false }));

const words = (count: number) => Array.from({ length: count }, (_, i) => `word${i}`).join(' ');

function printed(page: FittedPage, field: keyof FittedPage['texts']) {
  return page.texts[field]?.lines.map((line) => line.text) ?? [];
}

function stackHeight(page: FittedPage, stack: (typeof STACKS)['poster'][number]) {
  return stack.boxes.reduce((sum, { field }) => {
    if (field === 'languages') {
      return page.languages ? sum + page.languages.gap + page.languages.height : sum;
    }
    const text = page.texts[field];
    return text ? sum + text.gap + Math.max(text.height, text.icon?.size ?? 0) : sum;
  }, 0);
}

describe('fitPage', () => {
  it('prints a short headline at its largest size, and larger for one language', () => {
    const headline = 'Listen\nin English';

    expect(pageOf('poster', { headline }).texts.headline?.size).toBe(104);
    expect(pageOf('poster', { headline, languages: named('English') }).texts.headline?.size).toBe(
      128,
    );
    expect(pageOf('poster', { headline, languages: [] }).texts.headline?.size).toBe(104);
  });

  it('lists languages only from two up, with the icon beside the subheading for one', () => {
    expect(
      pageOf('poster')
        .languages?.rows.flat()
        .map(({ name }) => name),
    ).toEqual(['English', 'Deutsch', 'Español']);
    expect(pageOf('poster').texts.subheading?.icon).toBeNull();

    const single = pageOf('poster', { languages: named(' English ', '') });
    expect(single.languages).toBeNull();
    expect(single.texts.subheading?.icon).not.toBeNull();

    const none = pageOf('poster', { languages: [] });
    expect(none.languages).toBeNull();
    expect(none.texts.subheading?.icon).toBeNull();
  });

  it('keeps typed line breaks on a sheet and drops them on a card', () => {
    expect(printed(pageOf('poster'), 'headline')).toEqual(['Listen in', 'your language']);
    expect(printed(pageOf('cards'), 'headline').join(' ')).toBe('Listen in your language');
  });

  it('shrinks the neighbours of a long text along with it', () => {
    const page = pageOf('poster', {
      eventName: words(30),
      description: words(40),
      headline: words(20),
    });

    expect(page.texts.headline?.size).toBeLessThan(104);
    expect(page.texts.subheading?.size).toBeLessThan(pageOf('poster').texts.subheading?.size ?? 0);
  });

  it('cuts a text that does not fit at its smallest size and says where', () => {
    const page = pageOf('poster', { description: words(300) });
    const description = page.texts.description;

    expect(description?.size).toBe(14);
    const lines = printed(page, 'description');
    expect(lines.at(-1)?.endsWith('…')).toBe(true);
    expect(lines.join(' ').endsWith(`${description?.stopsAt}…`)).toBe(true);
    expect(description?.stopsAt?.split(' ')).toHaveLength(4);
    expect(countCuts(page)).toBe(1);
  });

  it('gives an empty text no room at all', () => {
    const page = pageOf('poster', { eventName: ' ', description: '' });

    expect(page.texts.eventName).toBeUndefined();
    expect(page.texts.description).toBeUndefined();
    expect(page.texts.headline?.gap).toBe(0);
  });

  it('breaks a word wider than its box instead of letting it run out', () => {
    const page = pageOf('cards', { cardApp: 'x'.repeat(60) });
    const box = page.texts.cardApp?.box;

    expect(printed(page, 'cardApp').length).toBeGreaterThan(1);
    for (const line of printed(page, 'cardApp')) {
      expect(line.length * 0.5 * (page.texts.cardApp?.size ?? 0)).toBeLessThanOrEqual(
        box?.width ?? 0,
      );
    }
    expect(printed(page, 'cardApp').join('')).toBe('x'.repeat(60));
  });

  it('balances the lines of a centred text without adding one', () => {
    const [first = '', second = ''] = printed(
      pageOf('sign', { scanTitle: 'Scan the code right here to listen' }),
      'scanTitle',
    );

    expect(Math.abs(first.length - second.length)).toBeLessThan(8);
  });

  it('fills in the address', () => {
    expect(printed(pageOf('sign'), 'addressLine').join(' ')).toBe(
      'Or open listen.example.org and enter the PIN',
    );
  });

  it('ends a list with too many languages in an ellipsis and names the last one kept', () => {
    const languages = named(...Array.from({ length: 60 }, (_, i) => `Language ${i}`));
    const page = pageOf('cards', { languages });
    const names = page.languages?.rows.flat().map(({ name }) => name) ?? [];

    expect(names.at(-1)).toBe('…');
    expect(page.languages?.stopsAt).toBe(names.at(-2));
    expect(countCuts(page)).toBe(1);
  });

  it('shortens a single language name wider than the page', () => {
    const page = pageOf('cards', { languages: named('English', 'n'.repeat(120)) });

    expect(page.languages?.shortened).toBe(true);
    expect(page.languages?.stopsAt).toBeNull();
    expect(page.languages?.rows.flat().at(-1)?.name).toMatch(/^n+…$/);
  });

  it('reports characters the fonts lack, on the field that has them', () => {
    const page = pageOf('poster', { headline: 'استمع', languages: named('English', 'عربي') });

    expect(page.missing.headline).toContain('س');
    expect(page.missing.languages).toContain('ع');
    expect(page.missing.subheading).toBeUndefined();
  });

  describe('the mark of an AI voice', () => {
    const languages = [...named('English'), { name: 'German', aiVoice: true }];
    const chips = (page: FittedPage) => page.languages?.rows.flat() ?? [];

    it('stands after an AI voice and nothing else, inside its chip', () => {
      const [english, german] = chips(pageOf('poster', { languages, aiMark: ' MI-hang ' }));

      expect(english?.mark).toBeNull();
      expect(german?.mark?.text).toBe('MI-hang');
      const end = (german?.mark?.left ?? 0) + 'MI-hang'.length * 0.5 * (german?.mark?.size ?? 0);
      expect(end).toBeLessThan(german?.width ?? 0);
    });

    it('is printed in English while its field is empty', () => {
      expect(chips(pageOf('sign', { languages, aiMark: ' \n' }))[1]?.mark?.text).toBe('AI voice');
    });

    it('is cut when it is too long, and leaves the name before it', () => {
      const page = pageOf('cards', { languages, aiMark: 'm'.repeat(200) });
      const german = chips(page)[1];

      expect(german?.name).toBe('German');
      expect(german?.mark?.text).toMatch(/^m+…$/);
      expect(page.languages).toMatchObject({ markShortened: true, shortened: false });
      expect(countCuts(page)).toBe(1);
    });

    it('stays when the name before it is too long', () => {
      const page = pageOf('cards', {
        languages: [...named('English'), { name: 'n'.repeat(120), aiVoice: true }],
      });

      expect(chips(page)[1]).toMatchObject({ mark: { text: 'AI voice' } });
      expect(page.languages).toMatchObject({ markShortened: false, shortened: true });
    });

    it('reports characters the fonts lack on its own field', () => {
      const page = pageOf('poster', { languages, aiMark: 'صوت' });
      expect(page.missing.aiMark).toContain('ص');
      expect(page.missing.languages).toBeUndefined();
    });
  });

  it.each(PRINT_TEMPLATES)('keeps every stack of the %s inside its height', (template) => {
    const long = Object.fromEntries(
      Object.entries(TEXTS).map(([field, value]) => [
        field,
        Array.isArray(value)
          ? named(...Array.from({ length: 40 }, (_, i) => `Language ${i}`))
          : words(300),
      ]),
    ) as PrintTexts;

    for (const changes of [{}, long, { ...long, languages: named('English') }]) {
      const page = pageOf(template, changes);
      for (const stack of STACKS[template]) {
        expect(stackHeight(page, stack)).toBeLessThanOrEqual(stack.available);
      }
    }
  });
});
