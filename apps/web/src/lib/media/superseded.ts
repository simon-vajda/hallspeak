/**
 * The call was overtaken while in flight — by a reset, or by the guest no longer wanting the
 * audio — so its answer is stale. An expected outcome of a race, not a failure: callers swallow
 * it and let whatever overtook the call decide what happens next.
 */
export const SUPERSEDED = 'superseded';

export function isSuperseded(error: unknown): boolean {
  return error instanceof Error && error.message === SUPERSEDED;
}
