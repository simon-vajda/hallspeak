import type { components } from '@hallspeak/contract/openapi';
import type { DisableNotice } from '@/lib/admin-live-warning';
import { plural } from '@/lib/format';

/** Who loses their audio with the Gemini key. Null when nobody listens to an AI voice. */
export function voiceAudienceNotice(
  events: Pick<components['schemas']['AdminEventDetail'], 'channels'>[] | undefined,
  live: { known: boolean; channels: ReadonlyMap<number, { listeners: number }> },
): DisableNotice | null {
  if (events === undefined || !live.known) {
    return {
      tone: 'unknown',
      message: 'Whether anyone is listening right now could not be checked.',
    };
  }
  const guests = events
    .flatMap(({ channels }) => channels)
    .filter(({ kind }) => kind === 'ai_voice')
    .reduce((sum, { id }) => sum + (live.channels.get(id)?.listeners ?? 0), 0);

  return guests === 0
    ? null
    : {
        tone: 'live',
        message: `${plural(guests, 'guest')} ${guests === 1 ? 'is' : 'are'} listening to an AI voice right now.`,
      };
}
