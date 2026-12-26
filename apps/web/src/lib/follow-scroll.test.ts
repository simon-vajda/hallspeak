import { describe, expect, it } from 'vitest';
import { isAtEnd } from './follow-scroll';

const at = (scrollTop: number) => isAtEnd({ scrollTop, scrollHeight: 1000, clientHeight: 200 });

describe('isAtEnd', () => {
  it('holds at the end and within a few pixels of it', () => {
    expect(at(800)).toBe(true);
    expect(at(799.5)).toBe(true);
    expect(at(792)).toBe(true);
  });

  it('ends once the reader has scrolled up further', () => {
    expect(at(791)).toBe(false);
    expect(at(0)).toBe(false);
  });

  it('holds for text that does not fill its box, and past the end on an overscroll', () => {
    expect(isAtEnd({ scrollTop: 0, scrollHeight: 200, clientHeight: 200 })).toBe(true);
    expect(at(830)).toBe(true);
  });
});
