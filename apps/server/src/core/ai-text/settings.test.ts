import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useLogDestination } from '../../lib/log';
import {
  aiTextKey,
  aiTextSettings,
  removeAiTextKey,
  saveAiTextKey,
  startAiSettings,
} from './settings';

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

describe('the provider key', () => {
  it('starts absent', () => {
    expect(aiTextKey()).toBeNull();
    expect(aiTextSettings()).toEqual({ provider: 'soniox', keySavedAt: null });
    expect(logged).toBe('');
  });

  it('survives a restart in a file only the server can read', () => {
    saveAiTextKey({ provider: 'soniox', apiKey: KEY });
    const { keySavedAt } = aiTextSettings();

    startAiSettings(path);

    expect(aiTextKey()).toEqual({ provider: 'soniox', apiKey: KEY });
    expect(aiTextSettings()).toEqual({ provider: 'soniox', keySavedAt });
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
