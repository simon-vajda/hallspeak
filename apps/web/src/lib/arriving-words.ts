import type { AiTextColumnState } from '@hallspeak/client-core/channel';
import { useState } from 'react';

const WORD_STEP_MS = 70;
/** How long a word may wait for the ones before it: an interpreter reads along with the speech. */
export const MAX_WAIT_MS = 500;
/** Older words become plain text, so that hours of speech do not become thousands of elements. */
export const RECENT_WORDS = 40;

export interface ArrivingWord {
  /** Its place in the whole text, which a correction by the provider does not change. */
  index: number;
  /** With the space in front of it. */
  text: string;
  final: boolean;
  /** How long after it was added it appears, or null for a word that is simply there. */
  delayMs: number | null;
}

export interface ArrivingWords {
  source: AiTextColumnState;
  before: string;
  words: ArrivingWord[];
  /** How many words have been on screen, including any the provider took back. */
  shown: number;
  nextAt: number;
}

function split(text: string, finalLength: number, firstIndex: number): ArrivingWord[] {
  return Array.from(text.matchAll(/\s*\S+/g), (match, i) => ({
    index: firstIndex + i,
    text: match[0],
    final: match.index + match[0].length <= finalLength,
    delayMs: null,
  }));
}

function retire(state: ArrivingWords): ArrivingWords {
  const old = state.words.slice(0, -RECENT_WORDS);
  const open = old.findIndex((word) => !word.final);
  const retired = open === -1 ? old : old.slice(0, open);
  if (retired.length === 0) {
    return state;
  }
  return {
    ...state,
    before: state.before + retired.map((word) => word.text).join(''),
    words: state.words.slice(retired.length),
  };
}

/** Text that was there before its reader: nothing in it is arriving. */
export function presentWords(source: AiTextColumnState): ArrivingWords {
  const words = split(source.settled + source.tail, source.settled.length, 0);
  return retire({ source, before: '', words, shown: words.length, nextAt: 0 });
}

export function arriveWords(
  state: ArrivingWords,
  source: AiTextColumnState,
  now: number,
): ArrivingWords {
  const { before } = state;
  if (!source.settled.startsWith(before)) {
    return presentWords(source);
  }
  const firstIndex = state.words[0]?.index ?? 0;
  const words = split(
    source.settled.slice(before.length) + source.tail,
    source.settled.length - before.length,
    firstIndex,
  );
  const count = firstIndex + words.length;
  const start = Math.max(now, state.nextAt);
  const added = Math.max(0, count - state.shown);
  const step = added === 0 ? 0 : Math.min(WORD_STEP_MS, (now + MAX_WAIT_MS - start) / added);

  return retire({
    source,
    before,
    words: words.map((word, i) => ({
      ...word,
      delayMs:
        word.index >= state.shown
          ? Math.round(start - now + (word.index - state.shown) * step)
          : (state.words[i]?.delayMs ?? null),
    })),
    shown: Math.max(state.shown, count),
    nextAt: added === 0 ? state.nextAt : start + added * step,
  });
}

/** Splits a growing text so that the words added to it can appear one after the other. */
export function useArrivingWords(source: AiTextColumnState): ArrivingWords {
  const [state, setState] = useState(() => presentWords(source));
  if (state.source === source) {
    return state;
  }
  const next = arriveWords(state, source, performance.now());
  setState(next);
  return next;
}
