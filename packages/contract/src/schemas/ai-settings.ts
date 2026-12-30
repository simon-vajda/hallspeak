import { z } from '@hono/zod-openapi';

export const AiTextProviderId = z.enum(['soniox']).openapi('AiTextProviderId');
export const AiVoiceProviderId = z.enum(['gemini']).openapi('AiVoiceProviderId');

// The key itself is write-only: no response carries it or any part of it.
export const AiSettings = z
  .object({
    aiText: z.object({
      provider: AiTextProviderId,
      keySavedAt: z.int().nullable(),
    }),
    aiVoice: z.object({
      provider: AiVoiceProviderId,
      keySavedAt: z.int().nullable(),
    }),
  })
  .openapi('AiSettings');

// The characters of an HTTP token, because a key travels in a header or in a WebSocket
// subprotocol. Both quote an invalid one in the error they throw.
const ApiKey = z
  .string()
  .trim()
  .min(1)
  .max(512)
  .regex(/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/, 'The key contains a character no key can have.');

export const SaveAiTextKeyBody = z
  .object({ provider: AiTextProviderId, apiKey: ApiKey })
  .openapi('SaveAiTextKeyBody');

export const SaveAiVoiceKeyBody = z
  .object({ provider: AiVoiceProviderId, apiKey: ApiKey })
  .openapi('SaveAiVoiceKeyBody');

export const AiKeyCheck = z
  .object({ result: z.enum(['accepted', 'rejected', 'unchecked']) })
  .openapi('AiKeyCheck');

export const AiTextLanguages = z
  .object({ languages: z.array(z.string()) })
  .openapi('AiTextLanguages');

export const AiVoiceLanguages = z
  .object({ languages: z.array(z.string()) })
  .openapi('AiVoiceLanguages');

// The first one is what a new channel starts with.
export const AiVoicePresets = z
  .object({
    voices: z.array(z.object({ id: z.string(), gender: z.string(), description: z.string() })),
  })
  .openapi('AiVoicePresets');
