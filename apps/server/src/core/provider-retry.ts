const RETRY_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000];

/**
 * For a failure that asking again does not cure by itself. Trying anyway is how text or a
 * voice returns once an admin has put it right.
 */
export const SLOW_RETRY_MS = 60_000;

/** How long to wait after a temporary failure that `failures` others came before. */
export function retryDelay(failures: number): number {
  return RETRY_DELAYS_MS[Math.min(failures, RETRY_DELAYS_MS.length - 1)] ?? SLOW_RETRY_MS;
}
