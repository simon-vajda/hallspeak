import { describe, expect, it } from 'vitest';
import { readLayoutPositions } from './layout-positions';

describe('readLayoutPositions', () => {
  it('adds up the offsets of every ancestor', () => {
    const layout = {
      children: [
        {
          box: { left: 0, top: 0, width: 595, height: 842 },
          children: [
            {
              box: { left: 30, top: 40, width: 500, height: 700 },
              children: [
                { props: { id: 'headline' }, box: { left: 5, top: 6, width: 100, height: 20 } },
              ],
            },
          ],
        },
      ],
    };

    expect(readLayoutPositions(layout)).toEqual([
      { field: 'headline', x: 35, y: 46, width: 100, height: 20 },
    ]);
  });

  it.each([
    ['undefined', undefined],
    ['a tree without children', { type: 'DOCUMENT' }],
    ['children that are not a list', { children: 'none' }],
    ['a named node without a box', { children: [{ props: { id: 'headline' } }, null, 3] }],
    ['a box of another shape', { children: [{ props: { id: 'headline' }, box: { x: 1, y: 2 } }] }],
  ])('gives no positions for %s', (_, layout) => {
    expect(readLayoutPositions(layout)).toEqual([]);
  });
});
