import { describe, expect, it } from 'vitest';
import {
  type ArrivingWords,
  arriveWords,
  MAX_WAIT_MS,
  presentWords,
  RECENT_WORDS,
} from './arriving-words';

const column = (settled: string, tail = '') => ({ settled, tail });
const shape = ({ words }: ArrivingWords) => words.map((word) => [word.text, word.delayMs]);
const whole = ({ before, words }: ArrivingWords) => before + words.map((w) => w.text).join('');
const many = (count: number) => Array.from({ length: count }, (_, i) => `w${i}`).join(' ');

describe('presentWords', () => {
  it('shows text that was already there without an entrance', () => {
    expect(shape(presentWords(column('One two', ' three')))).toEqual([
      ['One', null],
      [' two', null],
      [' three', null],
    ]);
  });
});

describe('arriveWords', () => {
  it('lets the words of one message appear one after the other', () => {
    const state = arriveWords(presentWords(column('One')), column('One', ' two three four'), 1_000);
    expect(shape(state)).toEqual([
      ['One', null],
      [' two', 0],
      [' three', 70],
      [' four', 140],
    ]);
  });

  it('queues a message behind words that are still waiting', () => {
    const first = arriveWords(presentWords(column('')), column('', 'One two three'), 1_000);
    const second = arriveWords(first, column('', 'One two three four'), 1_050);
    expect(shape(second).at(-1)).toEqual([' four', 160]);
  });

  it('never keeps a word waiting longer than the limit', () => {
    let state = presentWords(column(''));
    for (let message = 1; message <= 20; message += 1) {
      state = arriveWords(state, column('', many(message * 15)), 1_000 + message * 10);
      const delays = state.words.map((word) => word.delayMs ?? 0);
      expect(Math.max(...delays)).toBeLessThanOrEqual(MAX_WAIT_MS);
      expect(Math.min(...delays)).toBeGreaterThanOrEqual(0);
    }
  });

  it('does not repeat the entrance of a word that grows, is corrected or becomes final', () => {
    const first = arriveWords(presentWords(column('')), column('', 'Ke tes'), 1_000);
    const second = arriveWords(first, column('Kedves', ' testvérek'), 2_000);
    expect(second.words).toEqual([
      { index: 0, text: 'Kedves', final: true, delayMs: 0 },
      { index: 1, text: ' testvérek', final: false, delayMs: 70 },
    ]);
  });

  it('does not repeat it for a word that was taken back and returns', () => {
    const first = arriveWords(presentWords(column('')), column('', 'One two'), 1_000);
    const without = arriveWords(first, column('One'), 1_100);
    const again = arriveWords(without, column('One', ' two three'), 2_000);
    expect(shape(again)).toEqual([
      ['One', 0],
      [' two', null],
      [' three', 0],
    ]);
  });

  it('holds a word as changing until all of it is final', () => {
    const state = arriveWords(presentWords(column('')), column('a hit', 'ről'), 1_000);
    expect(state.words.map((word) => word.final)).toEqual([true, false]);
  });

  it('turns old final words into plain text without losing or moving any', () => {
    let state = presentWords(column(''));
    for (let count = 1; count <= 100; count += 1) {
      const text = `${many(count)}${count > 50 ? '\nnext line' : ''}`;
      state = arriveWords(state, column(text), count * 100);
      expect(whole(state)).toBe(text);
    }
    expect(state.words).toHaveLength(RECENT_WORDS);
    expect(state.words.at(-1)?.index).toBe(101);
  });

  it('keeps every word that may still change out of the plain text', () => {
    const state = arriveWords(presentWords(column('')), column('', many(RECENT_WORDS + 5)), 1_000);
    expect(state.before).toBe('');
  });

  it('starts over with a different text', () => {
    const long = presentWords(column(many(RECENT_WORDS + 5)));
    expect(shape(arriveWords(long, column('New'), 1_000))).toEqual([['New', null]]);
  });
});
