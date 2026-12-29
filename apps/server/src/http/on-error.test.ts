import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useLogDestination } from '../lib/log';
import { defaultHook } from './default-hook';
import { onError } from './on-error';

const { envMock } = vi.hoisted(() => ({
  envMock: { NODE_ENV: 'test', LOG_LEVEL: 'trace', LOG_DIR: '' },
}));
vi.mock('../env', () => ({ env: envMock }));

const PIN = '481902';
const INTERNAL = { code: 'internal_error', message: 'An unexpected error occurred.' };

let records: Record<string, unknown>[];

beforeEach(() => {
  records = [];
  useLogDestination({
    write(chunk: string) {
      records.push(JSON.parse(chunk));
    },
  });
});

function throwing(value: unknown) {
  const app = new OpenAPIHono();
  app.onError(onError);
  app.get('/', () => {
    throw value;
  });
  return app.request('/');
}

function postBody(contentType: string, body: string) {
  const app = new OpenAPIHono({ defaultHook });
  app.onError(onError);
  app.openapi(
    createRoute({
      method: 'post',
      path: '/',
      request: {
        body: {
          required: true,
          content: { 'application/json': { schema: z.object({ name: z.string() }) } },
        },
      },
      responses: { 204: { description: 'Accepted.' } },
    }),
    (c) => c.body(null, 204),
  );
  return app.request('/', { method: 'POST', headers: { 'Content-Type': contentType }, body });
}

describe('onError', () => {
  it.each([
    ['string', `no event for ${PIN}`],
    ['object', { pin: PIN }],
  ])('logs only the type of a thrown %s', async (thrownType, value) => {
    const res = await throwing(value);

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual(INTERNAL);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ msg: 'unhandled non-Error thrown', thrownType });
    expect(JSON.stringify(records)).not.toContain(PIN);
  });

  it.each([
    ['an Error', new Error('boom')],
    ['an Error caused by another', new Error('boom', { cause: new Error('underlying') })],
  ])('logs %s with its message', async (_name, value) => {
    const res = await throwing(value);

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual(INTERNAL);
    expect(records[0]).toMatchObject({ msg: 'unhandled error' });
    expect(JSON.stringify(records)).toContain('boom');
  });

  it.each([
    ['malformed JSON', 400, 'application/json', '{bad'],
    ['a body that is not JSON', 415, 'text/plain', '{"name":"x"}'],
    ['more than one media type', 415, 'application/json, application/json', '{"name":"x"}'],
  ])('answers %s with a %i and logs nothing', async (_name, status, contentType, body) => {
    const res = await postBody(contentType, body);

    expect(res.status).toBe(status);
    expect(await res.json()).toMatchObject({ code: 'invalid_request' });
    expect(records).toHaveLength(0);
  });

  it('leaves a well-formed body alone', async () => {
    expect((await postBody('application/json', '{"name":"x"}')).status).toBe(204);
  });
});
