import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { removeAiTextKey, removeAiVoiceKey } from '../../../core/ai-settings';
import { useLogDestination } from '../../../lib/log';
import { type ApiRequest, createTestApi } from '../../../testing/api';

const KEY = 'sk-secret-provider-key';
const PATH = '/admin/ai-settings/ai-text';
const VOICE_PATH = '/admin/ai-settings/ai-voice';
const NO_VOICE_KEY = { provider: 'gemini', keySavedAt: null };

let api: Awaited<ReturnType<typeof createTestApi>>['api'];
let cleanup: () => void;
let request: ApiRequest;
let logged: string;

beforeAll(async () => {
  const created = await createTestApi();
  ({ api, cleanup } = created);
  request = await created.signInAsAdmin();
});

afterAll(() => {
  cleanup();
});

beforeEach(() => {
  logged = '';
  useLogDestination({
    write(chunk: string) {
      logged += chunk;
    },
  });
});

afterEach(() => {
  removeAiTextKey();
  removeAiVoiceKey();
  vi.unstubAllGlobals();
});

const save = (apiKey: string) =>
  request(PATH, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ provider: 'soniox', apiKey }),
  });
const current = async () => (await request('/admin/ai-settings')).json();
const check = () => request(`${PATH}/check`, { method: 'POST' });

describe('AI settings', () => {
  it('reports that a key is saved without ever returning it', async () => {
    expect(await current()).toEqual({
      aiText: { provider: 'soniox', keySavedAt: null },
      aiVoice: NO_VOICE_KEY,
    });

    const saved = await save(`  ${KEY}\n`);
    const answers = [await saved.text(), JSON.stringify(await current())];

    expect(saved.status).toBe(200);
    for (const body of answers) {
      expect(JSON.parse(body)).toEqual({
        aiText: { provider: 'soniox', keySavedAt: expect.any(Number) },
        aiVoice: NO_VOICE_KEY,
      });
    }
  });

  it('trims the key before using it', async () => {
    const authorization = vi.fn();
    vi.stubGlobal('fetch', async (_url: string, init: { headers: Record<string, string> }) => {
      authorization(init.headers.Authorization);
      return new Response('{}');
    });
    await save(`  ${KEY}\n`);

    expect(await (await check()).json()).toEqual({ result: 'accepted' });
    expect(authorization).toHaveBeenCalledWith(`Bearer ${KEY}`);
  });

  it.each([
    ['empty', '  '],
    ['a line break', 'sk-secret\nprovider-key'],
    ['a zero-width space', 'sk-secret\u200bprovider-key'],
  ])('refuses a key with %s, keeps the old one, and repeats neither', async (_, apiKey) => {
    await save(KEY);
    const before = await current();

    const res = await save(apiKey);
    const body = await res.text();

    expect(res.status).toBe(400);
    expect(body).not.toContain('sk-secret');
    expect(logged).not.toContain('sk-secret');
    expect(await current()).toEqual(before);
  });

  it('forgets a removed key', async () => {
    await save(KEY);

    const res = await request(PATH, { method: 'DELETE' });

    expect(await res.json()).toEqual({
      aiText: { provider: 'soniox', keySavedAt: null },
      aiVoice: NO_VOICE_KEY,
    });
    for (const answer of [await check(), await request(`${PATH}/languages`)]) {
      expect(answer.status).toBe(409);
      expect(await answer.json()).toMatchObject({ code: 'no_key' });
    }
  });

  it('answers 502 when the provider gives no language list', async () => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 }));
    await save(KEY);

    const res = await request(`${PATH}/languages`);

    expect(res.status).toBe(502);
    expect(logged).toContain('could not list');
    expect(logged).not.toContain(KEY);
  });

  it('is closed without an admin session', async () => {
    for (const [method, path] of [
      ['GET', '/admin/ai-settings'],
      ['PUT', PATH],
      ['DELETE', PATH],
      ['POST', `${PATH}/check`],
      ['GET', `${PATH}/languages`],
      ['PUT', VOICE_PATH],
      ['DELETE', VOICE_PATH],
      ['POST', `${VOICE_PATH}/check`],
      ['GET', `${VOICE_PATH}/languages`],
      ['GET', `${VOICE_PATH}/voices`],
    ] as const) {
      expect((await api.request(path, { method })).status, `${method} ${path}`).toBe(401);
    }
  });
});

describe('the AI voice key', () => {
  const VOICE_KEY = 'AIza-secret-voice-key';
  const saveVoice = (body: object) =>
    request(VOICE_PATH, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('is saved, checked and removed without ever being returned', async () => {
    const authorization = vi.fn();
    vi.stubGlobal('fetch', async (_url: string, init: { headers: Record<string, string> }) => {
      authorization(init.headers['x-goog-api-key']);
      return new Response('{}');
    });
    const saved = await saveVoice({ provider: 'gemini', apiKey: ` ${VOICE_KEY}\n` });
    const body = await saved.text();

    expect(saved.status).toBe(200);
    expect(JSON.parse(body)).toEqual({
      aiText: { provider: 'soniox', keySavedAt: null },
      aiVoice: { provider: 'gemini', keySavedAt: expect.any(Number) },
    });

    const checked = await request(`${VOICE_PATH}/check`, { method: 'POST' });
    expect(await checked.json()).toEqual({ result: 'accepted' });
    expect(authorization).toHaveBeenCalledWith(VOICE_KEY);

    const removed = await request(VOICE_PATH, { method: 'DELETE' });
    expect(await removed.json()).toMatchObject({ aiVoice: NO_VOICE_KEY });
    expect((await request(`${VOICE_PATH}/check`, { method: 'POST' })).status).toBe(409);
    expect(logged).not.toContain(VOICE_KEY);
  });

  it('is refused under the name of another provider', async () => {
    expect((await saveVoice({ provider: 'soniox', apiKey: VOICE_KEY })).status).toBe(400);
  });

  it('is needed to list the voices, and not the languages', async () => {
    const languages = await request(`${VOICE_PATH}/languages`);
    expect(await languages.json()).toEqual({
      languages: expect.arrayContaining(['en', 'hu', 'pt-BR']),
    });
    expect((await request(`${VOICE_PATH}/voices`)).status).toBe(409);

    await saveVoice({ provider: 'gemini', apiKey: VOICE_KEY });
    const listed = { display_name: 'Kore', gender: 'female', description: 'Firm.' };
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ voices: [listed] })));
    expect(await (await request(`${VOICE_PATH}/voices`)).json()).toEqual({
      voices: [{ id: 'Kore', gender: 'female', description: 'Firm.' }],
    });

    vi.stubGlobal('fetch', async () => new Response('{}', { status: 500 }));
    expect((await request(`${VOICE_PATH}/voices`)).status).toBe(502);
    expect(logged).toContain('could not list the preset voices');
    expect(logged).not.toContain(VOICE_KEY);
  });
});
