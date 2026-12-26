import { describe, expect, it } from 'vitest';
import { numberRanges } from './number-ranges';

const numbers = (text: string) =>
  numberRanges(text).map(({ start, end }) => text.slice(start, end));

describe('numberRanges', () => {
  it.each([
    ['Let us read John 3:16.', ['3:16']],
    ['First Corinthians 13:4–7, Romans 5:1-11.', ['13:4–7', '5:1-11']],
    ['Wir lesen Johannes 3,16. 1. Korinther 13,4 bis 7.', ['3,16', '1', '13,4', '7']],
    ['Ezt a János 3:16-ban olvassuk.', ['3:16']],
    ['a János evangéliuma 3. fejezetének 16. versét', ['3', '16']],
    ['Откроем Иоанна 3:16.', ['3:16']],
    ['요한복음 3장 16절을 읽겠습니다.', ['3', '16']],
    ['我们来读约翰福音3章16节', ['3', '16']],
    ['نقرأ في يوحنا ٣:١٦', ['٣:١٦']],
    ['We meet at 10:30, all 1,200 of us, 4.5 km away.', ['10:30', '1,200', '4.5']],
  ])('finds every number in %s', (text, expected) => {
    expect(numbers(text)).toEqual(expected);
  });

  it('leaves out the marks around a number', () => {
    expect(numbers('(216), 23. "7": 5- 9–')).toEqual(['216', '23', '7', '5', '9']);
  });

  it('finds nothing in text without digits', () => {
    expect(numberRanges('')).toEqual([]);
    expect(numberRanges('They flourish there.')).toEqual([]);
  });
});
