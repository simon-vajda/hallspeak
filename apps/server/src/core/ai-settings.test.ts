import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useLogDestination } from '../lib/log';
import {
  aiSettings,
  aiTextKey,
  aiVoiceKey,
  removeAiTextKey,
  removeAiVoiceKey,
  saveAiTextKey,
  saveAiVoiceKey,
  startAiSettings,
} from './ai-settings';
import { type Notification, notifications } from './notifications';

const KEY = 'sk-secret-provider-key';

let dir: string;
let path: string;
let logged: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'hallspeak-ai-'));
  path = join(dir, 'ai.json');
  logged = '';
  useLogDestination({
    write(chunk: string) {
      logged += chunk;
    },
  });
  startAiSettings(path);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('the AI text key', () => {
  it('starts absent', () => {
    expect(aiTextKey()).toBeNull();
    expect(aiSettings().aiText).toEqual({ provider: 'soniox', keySavedAt: null });
    expect(logged).toBe('');
  });

  it('survives a restart in a file only the server can read', () => {
    saveAiTextKey({ provider: 'soniox', apiKey: KEY });
    const { keySavedAt } = aiSettings().aiText;

    startAiSettings(path);

    expect(aiTextKey()).toEqual({ provider: 'soniox', apiKey: KEY });
    expect(aiSettings().aiText).toEqual({ provider: 'soniox', keySavedAt });
    expect(keySavedAt).toBeGreaterThan(0);
    expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  it('is gone from the file once removed', () => {
    saveAiTextKey({ provider: 'soniox', apiKey: KEY });
    removeAiTextKey();

    expect(aiTextKey()).toBeNull();
    expect(readFileSync(path, 'utf8')).not.toContain(KEY);
    startAiSettings(path);
    expect(aiTextKey()).toBeNull();
  });

  it.each([
    ['cut short', `{"aiText":{"provider":"soniox","apiKey":"${KEY}`],
    ['stray text', `${KEY}`],
    ['missing fields', `{"aiText":{"apiKey":"${KEY}"}}`],
  ])('counts as absent when the file is damaged (%s), without quoting it', (_, content) => {
    writeFileSync(path, content);

    startAiSettings(path);

    expect(aiTextKey()).toBeNull();
    expect(logged).toContain('damaged');
    expect(logged).not.toContain(KEY.slice(0, 6));
  });
});

describe('the AI voice key', () => {
  const VOICE_KEY = 'AIza-secret-voice-key';

  it('is added to a file that only holds an AI text key', () => {
    writeFileSync(
      path,
      JSON.stringify({ aiText: { provider: 'soniox', apiKey: KEY, savedAt: 1 } }),
    );
    startAiSettings(path);
    expect(aiVoiceKey()).toBeNull();

    saveAiVoiceKey({ provider: 'gemini', apiKey: VOICE_KEY });
    startAiSettings(path);

    expect(aiTextKey()).toEqual({ provider: 'soniox', apiKey: KEY });
    expect(aiVoiceKey()).toEqual({ provider: 'gemini', apiKey: VOICE_KEY });
    expect(aiSettings()).toEqual({
      aiText: { provider: 'soniox', keySavedAt: 1 },
      aiVoice: { provider: 'gemini', keySavedAt: expect.any(Number) },
    });
  });

  it('is removed without the AI text key, and the other way round', () => {
    saveAiTextKey({ provider: 'soniox', apiKey: KEY });
    saveAiVoiceKey({ provider: 'gemini', apiKey: VOICE_KEY });

    removeAiVoiceKey();
    expect(aiVoiceKey()).toBeNull();
    expect(aiTextKey()).not.toBeNull();
    expect(readFileSync(path, 'utf8')).not.toContain(VOICE_KEY);

    saveAiVoiceKey({ provider: 'gemini', apiKey: VOICE_KEY });
    removeAiTextKey();
    expect(aiTextKey()).toBeNull();
    expect(aiVoiceKey()).not.toBeNull();
  });

  it('announces a change to its own feature alone', () => {
    const types: Notification['type'][] = [];
    const unsubscribe = notifications.subscribe(({ type }) => types.push(type));

    saveAiVoiceKey({ provider: 'gemini', apiKey: VOICE_KEY });
    removeAiVoiceKey();
    saveAiTextKey({ provider: 'soniox', apiKey: KEY });
    unsubscribe();

    expect(types).toEqual(['ai-voice-key-changed', 'ai-voice-key-changed', 'ai-text-key-changed']);
  });
});
