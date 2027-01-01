import { describe, expect, it } from 'vitest';
import { guestAccess } from './studio-access';

describe('guestAccess', () => {
  it('tells a hidden channel, a visible one and one it has not heard about apart', () => {
    expect(guestAccess({ hidden: true, aiText: null })).toBe('hidden');
    expect(guestAccess({ hidden: false, aiText: null })).toBe('open');
    expect(guestAccess(null)).toBe('unknown');
  });
});
