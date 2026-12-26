import type { components } from '@hallspeak/contract/openapi';
import type { QueryClient } from '@tanstack/react-query';
import { $api, fetchClient } from '@/api/client';

type AiSettings = components['schemas']['AiSettings'];
type KeyCheck = components['schemas']['AiTextKeyCheck']['result'];

export const PROVIDER_NAMES = { soniox: 'Soniox' } as const satisfies Record<
  AiSettings['aiText']['provider'],
  string
>;

export const aiSettingsQueryOptions = () => $api.queryOptions('get', '/admin/ai-settings');

/**
 * Asked again whenever the page opens, so an answer never outlives it, and once per saved key,
 * so the answer to the previous key is never shown for the next one.
 */
export const keyCheckQueryOptions = (keySavedAt: number | null) => ({
  queryKey: ['ai-text-key-check', keySavedAt],
  queryFn: async () => {
    const { data, error } = await fetchClient.POST('/admin/ai-settings/ai-text/check');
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
  provider: string,
  times: { savedAt: number; checkedAt: number; now: number },
): { title: string; note: string } {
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
        note: 'AI text will not run until it is replaced.',
      };
    case 'unchecked':
      return {
        title: 'Could not check this key',
        note: `${provider} did not answer. The key is saved and unchanged.`,
      };
  }
}

/** Why saving failed. The key is never quoted back. */
export function keySaveError(code: string | undefined): string {
  return code === 'invalid_request'
    ? 'This is not a valid key. Nothing was changed.'
    : 'Could not save the key. Nothing was changed — try again.';
}
