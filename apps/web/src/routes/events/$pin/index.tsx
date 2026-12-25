import { shouldThrowSettledQueryError } from '@hallspeak/client-core/query-retry';
import { formatEventPageTitle } from '@hallspeak/contract/page-titles';
import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { ChannelRow } from '@/components/guest/channel-row';
import { EventHeader } from '@/components/guest/event-header';
import { EventRouteError } from '@/components/guest/event-route-error';
import { useEnterEventSession } from '@/components/guest/event-session-provider';
import { EventSkeleton } from '@/components/guest/event-skeleton';
import { GuestShell } from '@/components/guest/guest-message';
import { MICRO_LABEL } from '@/components/micro-label';
import { listedOnline } from '@/lib/guest-channel-status';
import { publicEventQueryOptions } from '@/lib/public-queries';
import { useDocumentTitle } from '@/lib/use-document-title';

export const Route = createFileRoute('/events/$pin/')({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(publicEventQueryOptions(params.pin)),
  pendingComponent: EventSkeleton,
  errorComponent: EventRouteError,
  component: EventPage,
});

function EventPage() {
  const { pin } = Route.useParams();
  const { data, error, isFetching, refetch } = useSuspenseQuery(publicEventQueryOptions(pin));
  useDocumentTitle(formatEventPageTitle(data.name));

  const { status, hasConnected, channelStatuses } = useEnterEventSession();

  // Broadcasts that opened or closed during an outage were announced to nobody here, so the
  // list is read again once the connection is back.
  const dropped = useRef(false);
  useEffect(() => {
    if (status !== 'connected') {
      dropped.current = hasConnected;
      return;
    }
    if (dropped.current) {
      dropped.current = false;
      void refetch();
    }
  }, [status, hasConnected, refetch]);

  if (shouldThrowSettledQueryError(error, isFetching)) {
    throw error;
  }

  return (
    <GuestShell share={{ pin: data.pin, eventName: data.name }}>
      <div className="grid items-start gap-6 lg:grid-cols-2 lg:gap-16">
        <EventHeader
          name={data.name}
          description={data.description}
          pin={data.pin}
          className="lg:max-w-117.5"
        />

        <div className="flex flex-col gap-2.5 lg:gap-3">
          <h2 className={MICRO_LABEL}>Choose a channel</h2>
          {data.channels.map((channel) => (
            <ChannelRow
              key={channel.slug}
              channel={channel}
              pin={pin}
              online={listedOnline(channelStatuses[channel.slug], channel.online)}
            />
          ))}
        </div>
      </div>

      {/* Bottomed on a phone, where the design puts it; under the left column from `lg`. */}
      <p className="mt-auto pt-10 text-note text-muted-foreground lg:max-w-95">
        Channels turn on when their interpreter connects. Leave this page open — it updates on its
        own.
      </p>
    </GuestShell>
  );
}
