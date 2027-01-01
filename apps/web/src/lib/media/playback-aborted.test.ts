import { describe, expect, it } from 'vitest';
import { isPlaybackAborted } from './playback-aborted';

describe('isPlaybackAborted', () => {
  it('recognises a play() overtaken by a pause or a new source', () => {
    expect(isPlaybackAborted(new DOMException('interrupted', 'AbortError'))).toBe(true);
  });

  it.each(['NotAllowedError', 'NotSupportedError'])('keeps %s a failure', (name) => {
    expect(isPlaybackAborted(new DOMException('refused', name))).toBe(false);
  });

  it('does not match on the message of another error', () => {
    expect(isPlaybackAborted(new Error('AbortError'))).toBe(false);
    expect(isPlaybackAborted(undefined)).toBe(false);
  });
});
