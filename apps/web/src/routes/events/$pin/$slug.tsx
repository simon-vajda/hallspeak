import { shouldThrowSettledQueryError } from '@hallspeak/client-core/query-retry';
import { formatChannelPageTitle } from '@hallspeak/contract/page-titles';
import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { ChannelRouteError } from '@/components/guest/channel-route-error';
import { GuestMessage } from '@/components/guest/guest-message';
import { ListenerChannel } from '@/components/guest/listener-channel';
import { SpeakerChannel } from '@/components/speaker/speaker-channel';
import { VoiceChannel } from '@/components/voice/voice-channel';
import { loadPublicChannelRoute } from '@/lib/public-channel-route';
import { publicChannelQueryOptions } from '@/lib/public-queries';
import { useDocumentTitle } from '@/lib/use-document-title';

// One route for both roles: removing speaker_code degrades a speaker URL into a listener URL.
const SearchSchema = z.object({ speaker_code: z.string().optional() });

export const Route = createFileRoute('/events/$pin/$slug')({
  validateSearch: SearchSchema,
  loaderDeps: ({ search }) => ({ speakerCode: search.speaker_code }),
  loader: ({ context, params, deps }) =>
    loadPublicChannelRoute(context.queryClient, {
      pin: params.pin,
      slug: params.slug,
      speakerCode: deps.speakerCode,
    }),
  pendingComponent: () => <GuestMessage title="Opening the channel" body="One moment." />,
  errorComponent: ChannelRouteError,
  component: ChannelPage,
});

function ChannelPage() {
  const { pin, slug } = Route.useParams();
  const { speaker_code: speakerCode } = Route.useSearch();
  const {
    data: view,
    error,
    isFetching,
  } = useSuspenseQuery(publicChannelQueryOptions(pin, slug, speakerCode));
  useDocumentTitle(formatChannelPageTitle(view.event.name, view.channel.name));

  if (shouldThrowSettledQueryError(error, isFetching)) {
    throw error;
  }

  if (view.role === 'speaker') {
    if (speakerCode === undefined) {
      throw new Error('Speaker response did not have a speaker code.');
    }
    return view.channel.kind === 'ai_voice' ? (
      <VoiceChannel view={view} speakerCode={speakerCode} />
    ) : (
      <SpeakerChannel view={view} speakerCode={speakerCode} />
    );
  }

  return <ListenerChannel key={view.channel.slug} view={view} />;
}
