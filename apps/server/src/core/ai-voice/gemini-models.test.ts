import { AiVoiceInput } from '@hallspeak/contract/schemas';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLogDestination } from '../../lib/log';
import { checkGeminiKey, GEMINI_LANGUAGES, geminiPresetVoices } from './gemini-models';

const KEY = 'AIza-secret-voice-key';

let logged: string;

beforeEach(() => {
  logged = '';
  useLogDestination({
    write(chunk: string) {
      logged += chunk;
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const refusal = (reason: string) => ({
  error: { code: 400, message: `Refused ${KEY}`, details: [{ '@type': 'x', reason }] },
});

describe('checkGeminiKey', () => {
  it.each([
    [200, {}, 'accepted'],
    [400, refusal('API_KEY_INVALID'), 'rejected'],
    [400, refusal('SOMETHING_ELSE'), 'unchecked'],
    [400, 'not an object', 'unchecked'],
    [401, {}, 'rejected'],
    [403, {}, 'rejected'],
    [429, {}, 'unchecked'],
    [500, {}, 'unchecked'],
  ] as const)('reads %i with %j as %s', async (status, body, result) => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status }));

    expect(await checkGeminiKey(KEY)).toBe(result);
    expect(logged).not.toContain(KEY);
  });

  it('reads an answer that is not JSON as unchecked', async () => {
    vi.stubGlobal('fetch', async () => new Response('<html>', { status: 400 }));

    expect(await checkGeminiKey(KEY)).toBe('unchecked');
  });

  it('reads no answer as unchecked, and repeats nothing of the error', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error(`no route to https://example.org/?key=${KEY}`);
    });

    expect(await checkGeminiKey(KEY)).toBe('unchecked');
    expect(logged).not.toContain(KEY);
  });

  it('sends the key in a header and never in the address', async () => {
    const request = vi.fn(async (_url: string, _init: RequestInit) => new Response('{}'));
    vi.stubGlobal('fetch', request);

    await checkGeminiKey(KEY);

    const [url, init] = request.mock.calls[0] ?? [];
    expect(url).not.toContain(KEY);
    expect(new Headers(init?.headers).get('x-goog-api-key')).toBe(KEY);
  });
});

describe('geminiPresetVoices', () => {
  const voice = (display_name: string) => ({
    id: display_name.toLowerCase(),
    display_name,
    gender: 'female',
    description: 'Firm, direct voice. Recommended for news.',
  });
  const answer = (status: number, body: unknown) =>
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status }));

  it('offers the chosen voices that are still listed, the default first', async () => {
    answer(200, { voices: [voice('Achernar'), voice('Algieba'), voice('Kore')] });

    expect(await geminiPresetVoices(KEY)).toEqual([
      { id: 'Kore', gender: 'female', description: 'Firm, direct voice.' },
      { id: 'Algieba', gender: 'female', description: 'Firm, direct voice.' },
    ]);
  });

  it('copes with a voice that is not described', async () => {
    answer(200, { voices: [{ display_name: 'Kore' }] });

    expect(await geminiPresetVoices(KEY)).toEqual([{ id: 'Kore', gender: '', description: '' }]);
  });

  it.each([
    [400, {}],
    [200, {}],
    [200, { voices: [voice('Achernar')] }],
  ])('rejects an answer of %i with %j, without naming the key', async (status, body) => {
    answer(status, body);

    const failure = await geminiPresetVoices(KEY).catch((cause: unknown) => cause);

    expect(failure).toBeInstanceOf(Error);
    expect(String(failure)).not.toContain(KEY);
  });
});

describe('GEMINI_LANGUAGES', () => {
  it('holds only codes that a channel accepts, once each', () => {
    expect(new Set(GEMINI_LANGUAGES).size).toBe(GEMINI_LANGUAGES.length);
    for (const targetLanguage of GEMINI_LANGUAGES) {
      expect(
        AiVoiceInput.safeParse({ sourceChannelId: 1, targetLanguage, voice: 'Kore' }).success,
        targetLanguage,
      ).toBe(true);
    }
  });
});
