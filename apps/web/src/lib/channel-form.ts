import type { components } from '@hallspeak/contract/openapi';
import { SLUG_PATTERN } from '@hallspeak/contract/patterns';
import { z } from 'zod';
import type { AiTextAvailability } from '@/lib/ai-text-setup';

type AdminChannel = components['schemas']['AdminChannel'];

/** `Slug` in the contract is `min(1).max(40)` over `SLUG_PATTERN`. */
const SLUG_MAX = 40;

// Mirrors `CreateChannelBody` so the client rejects exactly what the server would. Restated
// rather than imported: the error copy below never crosses the wire.
export const channelFormSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Give the channel a name.')
      .max(120, 'Keep the name to 120 characters or fewer.'),
    slug: z
      .string()
      .trim()
      .min(1, 'Give the channel a slug.')
      .max(SLUG_MAX, `Keep the slug to ${SLUG_MAX} characters or fewer.`)
      .regex(SLUG_PATTERN, 'Lowercase letters and numbers, separated by single hyphens.'),
    enabled: z.boolean(),
    hidden: z.boolean(),
    aiText: z.object({
      on: z.boolean(),
      sourceChannelId: z.number().nullable(),
      targetLanguage: z.string().nullable(),
    }),
  })
  .superRefine(({ hidden, aiText }, context) => {
    if (hidden || !aiText.on) {
      return;
    }
    if (aiText.sourceChannelId === null) {
      context.addIssue({
        code: 'custom',
        path: ['aiText', 'sourceChannelId'],
        message: 'Choose the channel to translate from.',
      });
    }
    if (aiText.targetLanguage === null) {
      context.addIssue({
        code: 'custom',
        path: ['aiText', 'targetLanguage'],
        message: 'Choose the language to translate into.',
      });
    }
  });

export type ChannelFormValues = z.infer<typeof channelFormSchema>;

export function channelFormDefaults(
  channel?: Pick<AdminChannel, 'name' | 'slug' | 'enabled' | 'hidden' | 'aiText'>,
): ChannelFormValues {
  return {
    name: channel?.name ?? '',
    slug: channel?.slug ?? '',
    enabled: channel?.enabled ?? false,
    hidden: channel?.hidden ?? false,
    aiText: {
      on: channel?.aiText != null,
      sourceChannelId: channel?.aiText?.sourceChannelId ?? null,
      targetLanguage: channel?.aiText?.targetLanguage ?? null,
    },
  };
}

/**
 * What both kinds of save send. The setup is left out unless it could be edited, so a save
 * made while the key is missing leaves a stored setup alone; the server clears it on a hidden
 * channel.
 */
export function channelSettings(
  { name, enabled, hidden, aiText }: ChannelFormValues,
  availability: AiTextAvailability,
) {
  if (availability !== 'ready') {
    return { name, enabled, hidden };
  }
  const { on, sourceChannelId, targetLanguage } = aiText;
  return {
    name,
    enabled,
    hidden,
    aiText:
      on && sourceChannelId !== null && targetLanguage !== null
        ? { sourceChannelId, targetLanguage }
        : null,
  };
}

/**
 * Proposes a slug from a channel name: `Español` → `espanol`. Can return empty (a name of only
 * punctuation), which the schema reports as a missing slug rather than this inventing one.
 */
export function slugify(name: string) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX)
    .replace(/-+$/, '');
}
