import { z } from '@hono/zod-openapi';

export const AiTextProviderId = z.enum(['soniox']).openapi('AiTextProviderId');

// The key itself is write-only: no response carries it or any part of it.
export const AiSettings = z
  .object({
    aiText: z.object({
      provider: AiTextProviderId,
      keySavedAt: z.int().nullable(),
    }),
  })
  .openapi('AiSettings');

export const SaveAiTextKeyBody = z
  .object({
    provider: AiTextProviderId,
    // The characters of an HTTP token, because the key travels in a header and in a WebSocket
    // subprotocol. Both quote an invalid one in the error they throw.
    apiKey: z
      .string()
      .trim()
      .min(1)
      .max(512)
      .regex(/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/, 'The key contains a character no key can have.'),
  })
  .openapi('SaveAiTextKeyBody');

export const AiTextKeyCheck = z
  .object({ result: z.enum(['accepted', 'rejected', 'unchecked']) })
  .openapi('AiTextKeyCheck');

export const AiTextLanguages = z
  .object({ languages: z.array(z.string()) })
  .openapi('AiTextLanguages');
