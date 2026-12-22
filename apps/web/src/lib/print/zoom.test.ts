import { describe, expect, it } from 'vitest';
import { zoomIn, zoomLabel, zoomOut } from './zoom';

describe('zoomIn and zoomOut', () => {
  it('go to the neighbouring steps from a size between two', () => {
    expect(zoomIn(0.62)).toBe(0.75);
    expect(zoomOut(0.62)).toBe(0.5);
  });

  it('leave the step they are on', () => {
    expect(zoomIn(1)).toBe(1.25);
    expect(zoomOut(1)).toBe(0.75);
  });

  it('skip a step that would show the same percentage', () => {
    expect(zoomIn(0.7499)).toBe(1);
    expect(zoomOut(0.7501)).toBe(0.5);
  });

  it('end at the smallest and the largest step', () => {
    expect(zoomIn(3)).toBeNull();
    expect(zoomOut(0.25)).toBeNull();
    expect(zoomOut(0.2)).toBeNull();
  });
});

describe('zoomLabel', () => {
  it('rounds to a whole percentage', () => {
    expect(zoomLabel(0.6249)).toBe('62%');
  });
});
