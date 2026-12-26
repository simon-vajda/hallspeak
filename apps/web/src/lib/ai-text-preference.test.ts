import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AI_TEXT_PANEL_STORAGE_KEY,
  readAiTextPanelOn,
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
