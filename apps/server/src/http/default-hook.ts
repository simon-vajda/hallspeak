import type { Hook } from '@hono/zod-openapi';
import type { Env } from 'hono';
import { z } from 'zod';

/**
 * Turns @hono/zod-openapi validation failures into a 400 with a Problem body. A mounted
 * sub-app that declares no hook of its own inherits the one on the app it is mounted on.
 */
export const defaultHook: Hook<unknown, Env, string, unknown> = (result, c) => {
  if (!result.success) {
    return c.json({ code: 'invalid_request', message: z.prettifyError(result.error) }, 400);
  }
};
