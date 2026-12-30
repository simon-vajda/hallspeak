import { createRoute, z } from '@hono/zod-openapi';
import {
  AiKeyCheck,
  AiSettings,
  AiTextLanguages,
  AiVoiceLanguages,
  AiVoicePresets,
  SaveAiTextKeyBody,
  SaveAiVoiceKeyBody,
} from '../schemas/ai-settings';
import { ChangePasswordBody } from '../schemas/auth';
import {
  AdminChannel,
  AdminEvent,
  AdminEventDetail,
  AdminLiveEvent,
  CreateChannelBody,
  CreateEventBody,
  UpdateChannelBody,
  UpdateEventBody,
} from '../schemas/event';
import { Problem } from '../schemas/problem';

// Guarded by one middleware on the /admin prefix, which is why the prefix exists.
const TAGS = ['Admin'];

// z.coerce: a path parameter always arrives as a string.
const IdParam = z.object({ id: z.coerce.number().int().positive() });

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  content: { 'application/json': { schema } },
  description,
});
const problem = (description: string) => json(Problem, description);
/** Every route below sits behind requireAdmin, so every one of them can answer 401. */
const guarded = <T extends Record<number, unknown>>(responses: T) => ({
  ...responses,
  401: problem('Sign in first'),
});
const body = <T extends z.ZodType>(schema: T) => ({
  content: { 'application/json': { schema } },
  required: true as const,
});

export const adminListEvents = createRoute({
  method: 'get',
  path: '/admin/events',
  tags: TAGS,
  summary: 'Every event, enabled or not, with its channels',
  responses: guarded({ 200: json(z.array(AdminEventDetail), 'OK') }),
});

export const adminCreateEvent = createRoute({
  method: 'post',
  path: '/admin/events',
  tags: TAGS,
  summary: 'Create an event',
  request: { body: body(CreateEventBody) },
  responses: guarded({ 201: json(AdminEventDetail, 'Created'), 400: problem('Invalid body') }),
});

export const adminGetEvent = createRoute({
  method: 'get',
  path: '/admin/events/{id}',
  tags: TAGS,
  summary: 'One event with all its channels',
  request: { params: IdParam },
  responses: guarded({ 200: json(AdminEventDetail, 'OK'), 404: problem('No such event') }),
});

export const adminPatchEvent = createRoute({
  method: 'patch',
  path: '/admin/events/{id}',
  tags: TAGS,
  summary: 'Edit an event',
  request: { params: IdParam, body: body(UpdateEventBody) },
  responses: guarded({
    200: json(AdminEventDetail, 'OK'),
    400: problem('Invalid body'),
    404: problem('No such event'),
  }),
});

export const adminDeleteEvent = createRoute({
  method: 'delete',
  path: '/admin/events/{id}',
  tags: TAGS,
  summary: 'Delete an event and its channels',
  request: { params: IdParam },
  responses: guarded({ 204: { description: 'Deleted' }, 404: problem('No such event') }),
});

export const adminRegeneratePin = createRoute({
  method: 'post',
  path: '/admin/events/{id}/regenerate-pin',
  tags: TAGS,
  summary: 'Replace the event PIN, invalidating the old one immediately',
  request: { params: IdParam },
  responses: guarded({ 200: json(AdminEvent, 'OK'), 404: problem('No such event') }),
});

// No path parameter: one poll covers the events list and an event detail page alike.
export const adminGetLive = createRoute({
  method: 'get',
  path: '/admin/live',
  tags: TAGS,
  summary: 'Live channels across every event, with their listener counts',
  responses: guarded({ 200: json(z.array(AdminLiveEvent), 'OK') }),
});

export const adminCreateChannel = createRoute({
  method: 'post',
  path: '/admin/events/{id}/channels',
  tags: TAGS,
  summary: 'Add a channel to an event',
  request: { params: IdParam, body: body(CreateChannelBody) },
  responses: guarded({
    201: json(AdminChannel, 'Created'),
    400: problem('Invalid body'),
    404: problem('No such event'),
    409: problem('That slug is already used on this event'),
  }),
});

export const adminPatchChannel = createRoute({
  method: 'patch',
  path: '/admin/channels/{id}',
  tags: TAGS,
  summary: 'Edit a channel — never its slug',
  request: { params: IdParam, body: body(UpdateChannelBody) },
  responses: guarded({
    200: json(AdminChannel, 'OK'),
    400: problem('Invalid body'),
    404: problem('No such channel'),
  }),
});

export const adminDeleteChannel = createRoute({
  method: 'delete',
  path: '/admin/channels/{id}',
  tags: TAGS,
  summary: 'Delete a channel',
  request: { params: IdParam },
  responses: guarded({ 204: { description: 'Deleted' }, 404: problem('No such channel') }),
});

export const adminRegenerateSpeakerCode = createRoute({
  method: 'post',
  path: '/admin/channels/{id}/regenerate-speaker-code',
  tags: TAGS,
  summary: 'Replace the speaker code — the sole mitigation for a leaked one',
  request: { params: IdParam },
  responses: guarded({ 200: json(AdminChannel, 'OK'), 404: problem('No such channel') }),
});

export const adminChangePassword = createRoute({
  method: 'post',
  path: '/admin/password',
  tags: TAGS,
  summary: 'Change the administrator password and end every other session',
  request: { body: body(ChangePasswordBody) },
  responses: guarded({
    204: { description: 'Changed; this caller holds a fresh session' },
    400: problem('The new password does not meet the rules'),
    // Not 401: under /admin that means the session is gone, and a mistyped current password
    // must not sign the administrator out.
    403: problem('The current password does not match'),
    409: problem('Another password change is still in progress'),
    429: {
      ...problem('Too many attempts'),
      headers: z.object({
        'Retry-After': z.string().openapi({
          description: 'Whole seconds until another attempt may be made',
          example: '60',
        }),
      }),
    },
  }),
});

export const adminGetAiSettings = createRoute({
  method: 'get',
  path: '/admin/ai-settings',
  tags: TAGS,
  summary: 'Each AI feature, its provider and whether a key is saved — never the key',
  responses: guarded({ 200: json(AiSettings, 'OK') }),
});

export const adminSaveAiTextKey = createRoute({
  method: 'put',
  path: '/admin/ai-settings/ai-text',
  tags: TAGS,
  summary: 'Choose the AI text provider and save its key',
  request: { body: body(SaveAiTextKeyBody) },
  responses: guarded({ 200: json(AiSettings, 'Saved'), 400: problem('Invalid body') }),
});

export const adminRemoveAiTextKey = createRoute({
  method: 'delete',
  path: '/admin/ai-settings/ai-text',
  tags: TAGS,
  summary: 'Remove the AI text key',
  responses: guarded({ 200: json(AiSettings, 'Removed') }),
});

export const adminCheckAiTextKey = createRoute({
  method: 'post',
  path: '/admin/ai-settings/ai-text/check',
  tags: TAGS,
  summary: 'Ask the provider whether it accepts the saved key',
  responses: guarded({ 200: json(AiKeyCheck, 'OK'), 409: problem('No key is saved') }),
});

export const adminListAiTextLanguages = createRoute({
  method: 'get',
  path: '/admin/ai-settings/ai-text/languages',
  tags: TAGS,
  summary: 'The language codes the provider can translate into',
  responses: guarded({
    200: json(AiTextLanguages, 'OK'),
    409: problem('No key is saved'),
    502: problem('The provider did not answer or rejected the key'),
  }),
});

export const adminSaveAiVoiceKey = createRoute({
  method: 'put',
  path: '/admin/ai-settings/ai-voice',
  tags: TAGS,
  summary: 'Choose the AI voice provider and save its key',
  request: { body: body(SaveAiVoiceKeyBody) },
  responses: guarded({ 200: json(AiSettings, 'Saved'), 400: problem('Invalid body') }),
});

export const adminRemoveAiVoiceKey = createRoute({
  method: 'delete',
  path: '/admin/ai-settings/ai-voice',
  tags: TAGS,
  summary: 'Remove the AI voice key',
  responses: guarded({ 200: json(AiSettings, 'Removed') }),
});

export const adminCheckAiVoiceKey = createRoute({
  method: 'post',
  path: '/admin/ai-settings/ai-voice/check',
  tags: TAGS,
  summary: 'Ask the provider whether it accepts the saved key',
  responses: guarded({ 200: json(AiKeyCheck, 'OK'), 409: problem('No key is saved') }),
});

export const adminListAiVoiceLanguages = createRoute({
  method: 'get',
  path: '/admin/ai-settings/ai-voice/languages',
  tags: TAGS,
  summary: 'The language codes an AI voice can speak',
  responses: guarded({ 200: json(AiVoiceLanguages, 'OK') }),
});

export const adminListAiVoicePresets = createRoute({
  method: 'get',
  path: '/admin/ai-settings/ai-voice/voices',
  tags: TAGS,
  summary: 'The preset voices a channel can use, as the provider describes them',
  responses: guarded({
    200: json(AiVoicePresets, 'OK'),
    409: problem('No key is saved'),
    502: problem('The provider did not answer or rejected the key'),
  }),
});
