import { z } from '@hono/zod-openapi';
import { AI_TEXT_CONTEXT_MAX_LENGTH, PIN_PATTERN, SLUG_PATTERN } from './patterns';

export const Pin = z.string().regex(PIN_PATTERN).openapi({ example: '834912' });
export const Slug = z.string().min(1).max(40).regex(SLUG_PATTERN).openapi({ example: 'english' });

export const ChannelKind = z.enum(['interpreted', 'ai_voice']).openapi('ChannelKind');

export const PublicChannel = z
  .object({
    slug: Slug,
    name: z.string(),
    kind: ChannelKind,
    online: z.boolean(),
  })
  .openapi('PublicChannel');

export const PublicEvent = z
  .object({
    pin: Pin,
    name: z.string(),
    description: z.string().nullable(),
    // Enabled channels only, exactly as a disabled channel is invisible to a direct fetch.
    channels: z.array(PublicChannel),
  })
  .openapi('PublicEvent');

export const PublicChannelView = z
  .object({
    event: z.object({ pin: Pin, name: z.string() }),
    channel: PublicChannel,
    role: z.enum(['listener', 'speaker']),
  })
  .openapi('PublicChannelView');

const LanguageCode = z
  .string()
  .max(35)
  .regex(/^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$/)
  .openapi({ example: 'en' });

export const AiTextSetup = z
  .object({
    sourceChannelId: z.int().positive(),
    targetLanguage: LanguageCode,
  })
  .openapi('AiTextSetup');

export const AiVoiceInput = z
  .object({
    sourceChannelId: z.int().positive(),
    targetLanguage: LanguageCode,
    // Null imitates the voice of whoever speaks on the source.
    voice: z
      .string()
      .max(64)
      .regex(/^[A-Za-z0-9-]+$/)
      .nullable()
      .openapi({ example: 'Kore' }),
  })
  .openapi('AiVoiceInput');

// The source is null once its channel has been deleted.
// Not `AiVoiceInput.extend`: OpenAPI can only add to a named schema, so the generated type would
// keep a source that is never null.
export const AiVoiceSetup = z
  .object({ ...AiVoiceInput.shape, sourceChannelId: z.int().positive().nullable() })
  .openapi('AiVoiceSetup');

// Admin surfaces key on `id`, never on `pin` or `speakerCode`: those are regenerable,
// so a page keyed on one moves out from under the admin the moment they regenerate it.
export const AdminEvent = z
  .object({
    id: z.int().positive(),
    pin: Pin,
    name: z.string(),
    description: z.string().nullable(),
    aiTextContext: z.string().nullable(),
    enabled: z.boolean(),
    createdAt: z.int(),
    updatedAt: z.int(),
  })
  .openapi('AdminEvent');

export const AdminChannel = z
  .object({
    id: z.int().positive(),
    eventId: z.int().positive(),
    slug: Slug,
    name: z.string(),
    speakerCode: z.string(),
    enabled: z.boolean(),
    hidden: z.boolean(),
    kind: ChannelKind,
    aiText: AiTextSetup.nullable(),
    aiVoice: AiVoiceSetup.nullable(),
    createdAt: z.int(),
    updatedAt: z.int(),
  })
  .openapi('AdminChannel');

export const AdminEventDetail = AdminEvent.extend({
  channels: z.array(AdminChannel),
}).openapi('AdminEventDetail');

// Live runtime state, deliberately outside the admin DTOs: a row is not a DTO, and the web
// app patches those cached objects field by field, so a polled number folded in would have an
// optimistic patch fight the poll.
export const AdminLiveChannel = z
  .object({
    channelId: z.int().positive(),
    slug: Slug,
    // Always true in today's payload — the media facade enumerates live channels only. It is
    // explicit so the events list reads a flag rather than inferring liveness from presence.
    online: z.boolean(),
    muted: z.boolean(),
    listeners: z.int().nonnegative(),
    // Null on an interpreted channel, and while nothing is wrong.
    voiceProblem: z.enum(['interrupted', 'no_key', 'key_rejected', 'no_credit']).nullable(),
  })
  .openapi('AdminLiveChannel');

export const AdminLiveEvent = z
  .object({
    eventId: z.int().positive(),
    channels: z.array(AdminLiveChannel),
  })
  .openapi('AdminLiveEvent');

export const CreateEventBody = z
  .object({
    name: z.string().min(1).max(120),
    description: z.string().max(2000).nullish(),
    aiTextContext: z.string().max(AI_TEXT_CONTEXT_MAX_LENGTH).nullish(),
    enabled: z.boolean().optional(),
  })
  .openapi('CreateEventBody');

export const UpdateEventBody = CreateEventBody.partial().openapi('UpdateEventBody');

export const CreateChannelBody = z
  .object({
    slug: Slug,
    name: z.string().min(1).max(120),
    enabled: z.boolean().optional(),
    hidden: z.boolean().optional(),
    kind: ChannelKind.optional(),
    aiText: AiTextSetup.nullish(),
    aiVoice: AiVoiceInput.optional(),
  })
  .openapi('CreateChannelBody');

// No `slug` and no `kind`: both are immutable after creation. Strict, so sending one is a
// 400 rather than a silent no-op.
export const UpdateChannelBody = z
  .object({
    name: z.string().min(1).max(120).optional(),
    enabled: z.boolean().optional(),
    hidden: z.boolean().optional(),
    aiText: AiTextSetup.nullish(),
    aiVoice: AiVoiceInput.optional(),
  })
  .strict()
  .openapi('UpdateChannelBody');
