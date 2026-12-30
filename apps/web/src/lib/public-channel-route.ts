import { apiProblemCode } from '@hallspeak/client-core/query-retry';
import type { QueryClient } from '@tanstack/react-query';
import { publicChannelQueryOptions, publicEventQueryOptions } from '@/lib/public-queries';

export async function loadPublicChannelRoute(
  queryClient: QueryClient,
  { pin, slug, speakerCode }: { pin: string; slug: string; speakerCode: string | undefined },
): Promise<void> {
  const view = await queryClient
    .ensureQueryData(publicChannelQueryOptions(pin, slug, speakerCode))
    .catch(async (cause) => {
      // What an outdated link led to decides how its message reads, and only the channel's
      // public view still says.
      if (apiProblemCode(cause) === 'invalid_speaker_code') {
        await queryClient.prefetchQuery(publicChannelQueryOptions(pin, slug));
      }
      throw cause;
    });

  // Channel is required to enter. Event list only enriches listener switcher after entry.
  if (view.role === 'listener') {
    void queryClient.prefetchQuery(publicEventQueryOptions(pin));
  }
}
