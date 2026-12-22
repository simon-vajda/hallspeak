import { describe, expect, it } from 'vitest';
import { addressHint, cutNote, fieldWarnings, languagesHint } from './editor-copy';
import type { FittedPage, FittedText } from './fit';

const EMPTY: FittedPage = { texts: {}, languages: null, missing: {} };

const LANGUAGES = { size: 20, height: 30, gap: 0, rows: [], stopsAt: null, shortened: false };

function stoppingAt(stopsAt: string | null): FittedPage {
  return { ...EMPTY, texts: { headline: { stopsAt } as FittedText } };
}

describe('cutNote', () => {
  it('counts the texts that lost their end', () => {
    expect(cutNote(0)).toBeNull();
    expect(cutNote(1)).toBe('One text does not fit and ends in “…”.');
    expect(cutNote(3)).toBe('3 texts do not fit and end in “…”.');
  });
});

describe('fieldWarnings', () => {
  it('says nothing about a text that fits or is not on the page', () => {
    expect(fieldWarnings('headline', stoppingAt(null))).toEqual([]);
    expect(fieldWarnings('subheading', stoppingAt('in your'))).toEqual([]);
    expect(fieldWarnings('languages', EMPTY)).toEqual([]);
    expect(fieldWarnings('languages', { ...EMPTY, languages: LANGUAGES })).toEqual([]);
  });

  it('says where a cut text stops', () => {
    expect(fieldWarnings('headline', stoppingAt('in your…'))).toEqual([
      'Too long for this template, even at its smallest size. It stops at “in your…”',
    ]);
  });

  it('says where the languages stop, or that a name is too wide', () => {
    expect(
      fieldWarnings('languages', { ...EMPTY, languages: { ...LANGUAGES, stopsAt: 'Deutsch' } }),
    ).toEqual(['Too many for this template. The list stops after Deutsch.']);
    expect(
      fieldWarnings('languages', { ...EMPTY, languages: { ...LANGUAGES, shortened: true } }),
    ).toEqual(['A name is too long for this template and ends in “…”.']);
  });

  it('names the characters that cannot be printed, up to a point', () => {
    expect(fieldWarnings('headline', { ...EMPTY, missing: { headline: ['ع', 'ر'] } })).toEqual([
      'These characters cannot be printed: ع ر',
    ]);
    expect(
      fieldWarnings('headline', { ...EMPTY, missing: { headline: [...'一二三四五六七八九'] } }),
    ).toEqual(['These characters cannot be printed: 一 二 三 四 五 六 七 八 and others']);
  });
});

describe('hints', () => {
  it('shows what the address prints as, or that it is gone', () => {
    expect(addressHint('Open {address}', 'listen.example.org')).toBe(
      '{address} prints as listen.example.org.',
    );
    expect(addressHint('Open the page', 'listen.example.org')).toContain('Type {address}');
  });

  it('speaks up only for exactly one printed language', () => {
    expect(languagesHint(['English', ' '])).toContain('One language');
    expect(languagesHint([])).toBeNull();
    expect(languagesHint(['English', 'Deutsch'])).toBeNull();
  });
});
