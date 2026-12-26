import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AI_TEXT_ORIGINAL_STORAGE_KEY,
  AI_TEXT_PANEL_STORAGE_KEY,
  readAiTextOriginalShown,
  readAiTextPanelOn,
  writeAiTextOriginalShown,
  writeAiTextPanelOn,
} from './ai-text-preference';

function storage(entries: Record<string, string> = {}) {
  const held = new Map(Object.entries(entries));
  return {
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => void held.set(key, value),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('the AI text panel preference', () => {
  it('is on until somebody switches it off', () => {
    vi.stubGlobal('localStorage', storage());
    expect(readAiTextPanelOn()).toBe(true);
  });

  it('remembers off and on', () => {
    vi.stubGlobal('localStorage', storage());
    writeAiTextPanelOn(false);
    expect(readAiTextPanelOn()).toBe(false);
    writeAiTextPanelOn(true);
    expect(readAiTextPanelOn()).toBe(true);
  });

  it('is on for a value it does not know', () => {
    vi.stubGlobal('localStorage', storage({ [AI_TEXT_PANEL_STORAGE_KEY]: '{' }));
    expect(readAiTextPanelOn()).toBe(true);
  });

  it('is on where the browser refuses storage', () => {
    const refuse = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse });
    expect(() => writeAiTextPanelOn(false)).not.toThrow();
    expect(readAiTextPanelOn()).toBe(true);
  });
});

describe('the original text preference', () => {
  it('is hidden until somebody shows it', () => {
    vi.stubGlobal('localStorage', storage());
    expect(readAiTextOriginalShown()).toBe(false);
  });

  it('remembers shown and hidden, apart from the panel switch', () => {
    vi.stubGlobal('localStorage', storage());
    writeAiTextOriginalShown(true);
    expect(readAiTextOriginalShown()).toBe(true);
    writeAiTextPanelOn(false);
    expect(readAiTextOriginalShown()).toBe(true);
    writeAiTextOriginalShown(false);
    expect(readAiTextOriginalShown()).toBe(false);
  });

  it('is hidden for a value it does not know and where storage is refused', () => {
    vi.stubGlobal('localStorage', storage({ [AI_TEXT_ORIGINAL_STORAGE_KEY]: '{' }));
    expect(readAiTextOriginalShown()).toBe(false);
    const refuse = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse });
    expect(() => writeAiTextOriginalShown(true)).not.toThrow();
    expect(readAiTextOriginalShown()).toBe(false);
  });
});
