import type { components } from '@hallspeak/contract/openapi';
import { SLUG_PATTERN } from '@hallspeak/contract/patterns';
import { z } from 'zod';
import type { AiTextAvailability } from '@/lib/ai-text-setup';
import type { AiVoiceAvailability } from '@/lib/ai-voice-setup';

type AdminChannel = components['schemas']['AdminChannel'];

/** `Slug` in the contract is `min(1).max(40)` over `SLUG_PATTERN`. */
const SLUG_MAX = 40;

// Mirrors `CreateChannelBody` so the client rejects exactly what the server would. Restated
// rather than imported: the error copy below never crosses the wire.
export const channelFormSchema = z
  .object({
    kind: z.enum(['interpreted', 'ai_voice']),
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
    aiVoice: z.object({
      sourceChannelId: z.number().nullable(),
      targetLanguage: z.string().nullable(),
      /** The preset is kept while the speaker's own voice is chosen, for a change of mind. */
      own: z.boolean(),
      preset: z.string().nullable(),
    }),
  })
  .superRefine(({ kind, hidden, aiText, aiVoice }, context) => {
    if (kind === 'ai_voice') {
      const missing = (field: keyof typeof aiVoice, message: string) =>
        context.addIssue({ code: 'custom', path: ['aiVoice', field], message });
      if (aiVoice.sourceChannelId === null) {
        missing('sourceChannelId', 'Choose the channel to translate.');
      }
      if (aiVoice.targetLanguage === null) {
        missing('targetLanguage', 'Choose the language to speak.');
      }
      if (!aiVoice.own && aiVoice.preset === null) {
        missing('preset', 'Choose a voice.');
      }
      return;
    }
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
  channel?: Pick<
    AdminChannel,
    'kind' | 'name' | 'slug' | 'enabled' | 'hidden' | 'aiText' | 'aiVoice'
  >,
): ChannelFormValues {
  return {
    kind: channel?.kind ?? 'interpreted',
    name: channel?.name ?? '',
    slug: channel?.slug ?? '',
    enabled: channel?.enabled ?? false,
    hidden: channel?.hidden ?? false,
    aiText: {
      on: channel?.aiText != null,
      sourceChannelId: channel?.aiText?.sourceChannelId ?? null,
      targetLanguage: channel?.aiText?.targetLanguage ?? null,
    },
    aiVoice: {
      sourceChannelId: channel?.aiVoice?.sourceChannelId ?? null,
      targetLanguage: channel?.aiVoice?.targetLanguage ?? null,
      own: channel?.aiVoice != null && channel.aiVoice.voice === null,
      preset: channel?.aiVoice?.voice ?? null,
    },
  };
}

/** The voice part of a save, or null while a choice is missing. */
export function voiceSettings({
  sourceChannelId,
  targetLanguage,
  own,
  preset,
}: ChannelFormValues['aiVoice']): components['schemas']['AiVoiceInput'] | null {
  return sourceChannelId === null || targetLanguage === null || (!own && preset === null)
    ? null
    : { sourceChannelId, targetLanguage, voice: own ? null : preset };
}

/** A new AI voice needs a key and a source; an existing one can always be edited. */
export function canSave(
  kind: ChannelFormValues['kind'],
  creating: boolean,
  availability: AiVoiceAvailability,
): boolean {
  return !creating || kind === 'interpreted' || !['no_key', 'no_source'].includes(availability);
}

/**
 * What both kinds of save send. The setup is left out unless it could be edited, so a save
 * made while the key is missing leaves a stored setup alone; the server clears it on a hidden
 * channel.
 */
export function channelSettings(
  { kind, name, enabled, hidden, aiText, aiVoice }: ChannelFormValues,
  availability: AiTextAvailability,
) {
  if (kind === 'ai_voice') {
    const setup = voiceSettings(aiVoice);
    return { name, enabled, hidden, ...(setup ? { aiVoice: setup } : {}) };
  }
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
