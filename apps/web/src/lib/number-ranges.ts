export interface TextRange {
  start: number;
  end: number;
}

/** Digits of any script, joined by a mark such as the colon in 3:16 only between two of them. */
const NUMBER = /\p{Nd}+(?:[.,:/\-\u2010-\u2013]\p{Nd}+)*/gu;

/** Never holds a space, so a number is always inside one word. */
export function numberRanges(text: string): TextRange[] {
  return Array.from(text.matchAll(NUMBER), ({ index, 0: number }) => ({
    start: index,
    end: index + number.length,
  }));
}
