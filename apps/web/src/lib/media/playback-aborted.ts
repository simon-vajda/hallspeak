/**
 * A pending `play()` is rejected with `AbortError` when the element is paused or given a new
 * source before playback starts. Whatever did that decides what plays next, so the rejection
 * is not a failure. A refused or unsupported playback carries another name.
 */
export function isPlaybackAborted(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}
