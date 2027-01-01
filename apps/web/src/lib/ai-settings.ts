import type { components } from '@hallspeak/contract/openapi';
import type { QueryClient } from '@tanstack/react-query';
import { $api, fetchClient } from '@/api/client';

type AiSettings = components['schemas']['AiSettings'];
type KeyCheck = components['schemas']['AiKeyCheck']['result'];

export type AiFeature = keyof AiSettings;

export const AI_FEATURES = {
  aiText: {
    title: 'AI text',
    provider: 'Soniox',
    intro:
      'Interpreters read what the speaker just said, in the original and in their own language. Guests never see it. Works with a Soniox key.',
    keys: { label: 'Soniox Console', href: 'https://console.soniox.com' },
    keyNote: null,
    rejected: 'AI text will not run until it is replaced.',
    charges: {
      title: 'What Soniox charges for',
      text: 'Time, not words: pauses in the speech count too. Translation runs only while a source channel is on air and unmuted, and an interpreter is on air with the AI text panel on.',
      prices: { label: 'Soniox prices', href: 'https://soniox.com/pricing' },
    },
    receives: 'What Soniox receives',
  },
  aiVoice: {
    title: 'AI voice',
    provider: 'Gemini',
    intro:
      'Guests listen in a language that has no interpreter. An AI voice speaks it for them. Works with a Gemini key.',
    keys: { label: 'Google AI Studio', href: 'https://aistudio.google.com/apikey' },
    keyNote:
      'Use a key from a project with billing enabled. On the free tier, Google uses what is sent to improve its products.',
    rejected: 'AI voices stay interrupted until it is replaced.',
    charges: {
      title: 'What Google charges for',
      text: 'The time each AI voice channel is in use, however many guests listen. Nothing while nobody listens, or while the voice or its source is muted.',
      prices: { label: 'Gemini API prices', href: 'https://ai.google.dev/gemini-api/docs/pricing' },
    },
    receives: 'What Google receives',
  },
} as const satisfies Record<AiFeature, unknown>;

export const aiSettingsQueryOptions = () => $api.queryOptions('get', '/admin/ai-settings');

/**
 * Asked again whenever the page opens, so an answer never outlives it, and once per saved key,
 * so the answer to the previous key is never shown for the next one.
 */
export const keyCheckQueryOptions = (feature: AiFeature, keySavedAt: number | null) => ({
  queryKey: ['ai-key-check', feature, keySavedAt],
  queryFn: async () => {
    const { data, error } = await (feature === 'aiText'
      ? fetchClient.POST('/admin/ai-settings/ai-text/check')
      : fetchClient.POST('/admin/ai-settings/ai-voice/check'));
    if (!data) {
      throw error;
    }
    return data.result;
  },
  enabled: keySavedAt !== null,
  retry: false,
  gcTime: 0,
  staleTime: Number.POSITIVE_INFINITY,
});

export function storeAiSettings(queryClient: QueryClient, settings: AiSettings): void {
  queryClient.setQueryData(aiSettingsQueryOptions().queryKey, settings);
}

export async function saveAiKey(feature: AiFeature, apiKey: string): Promise<AiSettings> {
  const { data, error } = await (feature === 'aiText'
    ? fetchClient.PUT('/admin/ai-settings/ai-text', { body: { provider: 'soniox', apiKey } })
    : fetchClient.PUT('/admin/ai-settings/ai-voice', { body: { provider: 'gemini', apiKey } }));
  if (!data) {
    throw error;
  }
  return data;
}

export async function removeAiKey(feature: AiFeature): Promise<AiSettings> {
  const { data, error } = await (feature === 'aiText'
    ? fetchClient.DELETE('/admin/ai-settings/ai-text')
    : fetchClient.DELETE('/admin/ai-settings/ai-voice'));
  if (!data) {
    throw error;
  }
  return data;
}

export type KeyPanel =
  /** `replacing` differs from `none` in that the saved key keeps working. */
  { view: 'form'; replacing: boolean } | { view: 'saved'; status: 'checking' | KeyCheck };

/** `check` is undefined until this visit's check has an answer; a failed one says nothing. */
export function keyPanel(input: {
  keySavedAt: number | null;
  replacing: boolean;
  check: { pending: boolean; result: KeyCheck | undefined };
}): KeyPanel {
  if (input.keySavedAt === null) {
    return { view: 'form', replacing: false };
  }
  if (input.replacing) {
    return { view: 'form', replacing: true };
  }
  return {
    view: 'saved',
    status: input.check.pending ? 'checking' : (input.check.result ?? 'unchecked'),
  };
}

const SAVED_ON = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const CHECKED_AT = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

export function keyStatusCopy(
  status: 'checking' | KeyCheck,
  feature: AiFeature,
  times: { savedAt: number; checkedAt: number; now: number },
): { title: string; note: string } {
  const { provider, rejected } = AI_FEATURES[feature];
  switch (status) {
    case 'checking':
      return {
        title: 'Checking the key…',
        note: `It is saved. ${provider} has not answered yet.`,
      };
    case 'accepted': {
      const checked =
        times.now - times.checkedAt < 60_000
          ? 'just now'
          : `at ${CHECKED_AT.format(times.checkedAt)}`;
      return {
        title: `${provider} accepts this key`,
        note: `Saved ${SAVED_ON.format(times.savedAt)}, checked ${checked}`,
      };
    }
    case 'rejected':
      return {
        title: `${provider} rejected this key`,
        note: rejected,
      };
    case 'unchecked':
      return {
        title: 'Could not check this key',
        note: `${provider} did not answer. The key is saved and unchanged.`,
      };
  }
}

/** What the card says about itself, or null while nobody knows whether the key works. */
export function featureChip(
  keySavedAt: number | null,
  check: { pending: boolean; result: KeyCheck | undefined },
): { ready: boolean; label: string } | null {
  if (keySavedAt === null) {
    return { ready: false, label: 'Not set up' };
  }
  if (check.pending) {
    return null;
  }
  switch (check.result) {
    case 'accepted':
      return { ready: true, label: 'Ready to use' };
    case 'rejected':
      return { ready: false, label: 'Not running' };
    default:
      return null;
  }
}

/** Why saving failed. The key is never quoted back. */
export function keySaveError(code: string | undefined): string {
  return code === 'invalid_request'
    ? 'This is not a valid key. Nothing was changed.'
    : 'Could not save the key. Nothing was changed — try again.';
}
