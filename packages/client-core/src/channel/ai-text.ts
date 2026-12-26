import type { AiTextUpdate } from '@hallspeak/contract/socket';

/** One of the two flowing texts, with a line break wherever the provider was reached anew. */
export interface AiTextColumnState {
  settled: string;
  /** Words that may still change. */
  tail: string;
}

export interface AiTextState {
  /** The stream the last words came from, or null when more words must start a new line. */
  stream: number | null;
  original: AiTextColumnState;
  translation: AiTextColumnState;
  language: string | null;
}

const NO_TEXT: AiTextColumnState = { settled: '', tail: '' };

export const noAiText: AiTextState = {
  stream: null,
  original: NO_TEXT,
  translation: NO_TEXT,
  language: null,
};

function settle({ settled, tail }: AiTextColumnState): AiTextColumnState {
  return tail === '' ? { settled, tail } : { settled: settled + tail, tail: '' };
}

function onNewLine(column: AiTextColumnState): AiTextColumnState {
  const { settled } = settle(column);
  return { settled: settled === '' || settled.endsWith('\n') ? settled : `${settled}\n`, tail: '' };
}

/**
 * This studio stopped receiving, whether or not the stream itself goes on. The words that had
 * not settled never will here, so they stay as they are, and whatever comes next starts a line.
 */
export function interruptAiText(state: AiTextState): AiTextState {
  if (state.stream === null) {
    return state;
  }
  return {
    ...state,
    stream: null,
    original: settle(state.original),
    translation: settle(state.translation),
  };
}

export function applyAiText(state: AiTextState, update: AiTextUpdate): AiTextState {
  const add = (column: AiTextColumnState, { final, tail }: { final: string; tail: string }) => {
    const { settled } = update.stream === state.stream ? column : onNewLine(column);
    return { settled: settled + final, tail };
  };
  return {
    stream: update.stream,
    original: add(state.original, update.original),
    translation: add(state.translation, update.translation),
    language: update.language ?? state.language,
  };
}
