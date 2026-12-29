import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { toProblem } from '../lib/problem';

/**
 * Hono raises an HTTPException for a body it cannot read, which is the caller's fault. It
 * also wraps a thrown non-Error in an Error, copying a thrown string into the message, so
 * the original is unwrapped for toProblem to log by type alone.
 */
export function onError(err: Error, c: Context): Response {
  if (err instanceof HTTPException && err.status < 500) {
    return c.json({ code: 'invalid_request', message: err.message }, err.status);
  }
  const wrapsNonError = err.cause !== undefined && !(err.cause instanceof Error);
  return c.json(toProblem(wrapsNonError ? err.cause : err), 500);
}
