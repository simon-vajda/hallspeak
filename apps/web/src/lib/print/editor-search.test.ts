import { describe, expect, it } from 'vitest';
import { parsePrintSearch } from './editor-search';

describe('parsePrintSearch', () => {
  it('keeps a known template and step', () => {
    expect(parsePrintSearch({ template: 'cards', step: 'preview' })).toEqual({
      template: 'cards',
      step: 'preview',
    });
  });

  it.each([{}, { template: 'banner', step: 'cut' }, { template: ['sign'], step: 2 }])(
    'falls back to the poster and its texts for %j',
    (search) => {
      expect(parsePrintSearch(search)).toEqual({ template: 'poster' });
    },
  );
});
