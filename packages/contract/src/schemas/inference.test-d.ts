import type { z } from '@hono/zod-openapi';
import type { adminPatchEvent } from '../routes/admin';
import type { AdminEvent } from './event';

type PatchEventBody = (typeof adminPatchEvent.request.body.content)['application/json']['schema'];

// `skipLibCheck` hides a broken declaration in @hono/zod-openapi, which then turns every
// schema into `any` while the rest of the typecheck passes. Expecting a wrong value to be
// refused catches that; an `any` check does not, because an unresolved type satisfies it.

// @ts-expect-error an event name is a string
export const _eventName: z.infer<typeof AdminEvent>['name'] = 1;

// @ts-expect-error an event name is a string in a request body too
export const _patchedName: z.infer<PatchEventBody>['name'] = 1;
