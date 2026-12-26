import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkSonioxKey, SONIOX_MODEL, sonioxTargetLanguages } from './soniox-models';

const answer = (status: number, body: unknown = {}) =>
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status }));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('checkSonioxKey', () => {
  it.each([
    [200, 'accepted'],
    [401, 'rejected'],
    [403, 'rejected'],
    [429, 'unchecked'],
    [500, 'unchecked'],
  ] as const)('reads %i as %s', async (status, result) => {
    answer(status);

    expect(await checkSonioxKey('key')).toBe(result);
  });

  it('reads no answer as unchecked', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new DOMException('timed out', 'TimeoutError');
    });

    expect(await checkSonioxKey('key')).toBe('unchecked');
  });
});

describe('sonioxTargetLanguages', () => {
  const languages = [
    { code: 'hu', name: 'Hungarian' },
    { code: 'en', name: 'English' },
  ];
  const other = { id: 'stt-async-v6', languages: [{ code: 'xx' }], translation_targets: [] };

  it('offers every language of a model that translates into all of them', async () => {
    answer(200, {
      models: [
        other,
        {
          id: SONIOX_MODEL,
          languages,
          one_way_translation: 'all_languages',
          translation_targets: [],
        },
      ],
    });

    expect(await sonioxTargetLanguages('key')).toEqual(['hu', 'en']);
  });

  it('offers only the listed targets otherwise', async () => {
    answer(200, {
      models: [
        other,
        {
          id: SONIOX_MODEL,
          languages,
          one_way_translation: null,
          translation_targets: [{ target_language: 'en', source_languages: ['*'] }],
        },
      ],
    });

    expect(await sonioxTargetLanguages('key')).toEqual(['en']);
  });

  it('rejects when the key is refused or the model is gone', async () => {
    answer(401);
    await expect(sonioxTargetLanguages('key')).rejects.toThrow('401');

    answer(200, { models: [other] });
    await expect(sonioxTargetLanguages('key')).rejects.toThrow();
  });
});
