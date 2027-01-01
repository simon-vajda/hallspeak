import { afterEach, describe, expect, it, vi } from 'vitest';
import { readVoiceTextShown, writeVoiceTextShown } from './voice-text-preference';

function stub({ wide, storage }: { wide: boolean; storage: Pick<Storage, 'getItem' | 'setItem'> }) {
  vi.stubGlobal('matchMedia', () => ({ matches: wide }));
  vi.stubGlobal('localStorage', storage);
}

function memory(): Pick<Storage, 'getItem' | 'setItem'> {
  const held = new Map<string, string>();
  return {
    getItem: (key) => held.get(key) ?? null,
    setItem: (key, value) => void held.set(key, value),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('the voice text preference', () => {
  it('follows the width until somebody chooses', () => {
    stub({ wide: true, storage: memory() });
    expect(readVoiceTextShown()).toBe(true);
    stub({ wide: false, storage: memory() });
    expect(readVoiceTextShown()).toBe(false);
  });

  it('remembers the choice at any width', () => {
    const storage = memory();
    stub({ wide: true, storage });
    writeVoiceTextShown(false);
    expect(readVoiceTextShown()).toBe(false);
    stub({ wide: false, storage });
    writeVoiceTextShown(true);
    expect(readVoiceTextShown()).toBe(true);
  });

  it('follows the width where the browser refuses storage', () => {
    const refuse = () => {
      throw new Error('blocked');
    };
    stub({ wide: true, storage: { getItem: refuse, setItem: refuse } });
    expect(() => writeVoiceTextShown(false)).not.toThrow();
    expect(readVoiceTextShown()).toBe(true);
  });
});
