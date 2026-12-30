import { apiProblemCode, apiProblemMessage } from '@hallspeak/client-core/query-retry';
import type { components } from '@hallspeak/contract/openapi';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ErrorComponentProps, getRouteApi, Link } from '@tanstack/react-router';
import { useEffect } from 'react';
import { GuestMessage, GuestMessageAction } from '@/components/guest/guest-message';
import { Button } from '@/components/ui/button';
import { publicChannelQueryOptions } from '@/lib/public-queries';
import { useRouteQueryRetry } from '@/lib/use-route-query-retry';

type PublicChannelView = components['schemas']['PublicChannelView'];

const routeApi = getRouteApi('/events/$pin/$slug');

/** How often the page of a disabled AI voice asks whether it is enabled again. */
const REOPEN_POLL_MS = 5_000;

export function ChannelRouteError({ error }: ErrorComponentProps) {
  return apiProblemCode(error) === 'channel_disabled' ? (
    <DisabledVoice error={error} />
  ) : (
    <ChannelError error={error} />
  );
}

/** The link stopped being valid, so asking again would only be charged as a wrong guess. */
function isFinal(error: unknown): boolean {
  const code = apiProblemCode(error);
  return code === 'invalid_speaker_code' || code === 'not_found';
}

/** Asks again until the channel is back, or its answer becomes another one. */
function DisabledVoice({ error }: { error: unknown }) {
  const retry = useRouteQueryRetry();
  const { pin, slug } = routeApi.useParams();
  const { speaker_code: speakerCode } = routeApi.useSearch();
  const latest = useQuery({
    ...publicChannelQueryOptions(pin, slug, speakerCode),
    retry: false,
    refetchInterval: (query) => (isFinal(query.state.error) ? false : REOPEN_POLL_MS),
  });
  const reopened = latest.isSuccess;

  useEffect(() => {
    if (reopened) {
      retry();
    }
  }, [reopened, retry]);

  if (isFinal(latest.error)) {
    return <ChannelError error={latest.error} />;
  }

  return (
    <GuestMessage
      title={apiProblemMessage(error) ?? 'This channel is switched off'}
      body="The organiser disabled this channel, so guests cannot listen and the voice does not run. This page opens by itself when the channel is enabled again."
    />
  );
}

/** Whether the link led to the control page of an AI voice, as far as this browser has seen. */
function useLedToVoice(): boolean {
  const queryClient = useQueryClient();
  const { pin, slug } = routeApi.useParams();
  const { speaker_code: speakerCode } = routeApi.useSearch();
  const view =
    queryClient.getQueryData<PublicChannelView>(
      publicChannelQueryOptions(pin, slug, speakerCode).queryKey,
    ) ?? queryClient.getQueryData<PublicChannelView>(publicChannelQueryOptions(pin, slug).queryKey);
  return view?.channel.kind === 'ai_voice';
}

function ChannelError({ error }: { error: unknown }) {
  const retry = useRouteQueryRetry();
  const { pin } = routeApi.useParams();
  const ledToVoice = useLedToVoice();
  const code = apiProblemCode(error);

  if (code === 'invalid_speaker_code') {
    return (
      <GuestMessage
        title={ledToVoice ? 'That control link is out of date' : 'That speaker link is out of date'}
        body={
          ledToVoice
            ? 'Its code has been changed since the link was shared. Ask the organiser for the current one, or listen as a guest without it.'
            : 'Its code has been regenerated since the link was shared. Ask the organiser for the current one — or listen in without it.'
        }
      >
        <GuestMessageAction link={<Link to="/events/$pin" params={{ pin }} />}>
          Listen instead
        </GuestMessageAction>
      </GuestMessage>
    );
  }

  if (code === 'not_found') {
    return (
      <GuestMessage
        title="No such channel"
        body="This channel may have been renamed or switched off. The event's other channels are still there."
      >
        <GuestMessageAction link={<Link to="/events/$pin" params={{ pin }} />}>
          Back to channels
        </GuestMessageAction>
      </GuestMessage>
    );
  }

  if (code === 'rate_limited') {
    return (
      <GuestMessage title="Too many incorrect links" body="Wait a moment before trying again.">
        <GuestMessageAction link={<Link to="/" />}>Back to PIN entry</GuestMessageAction>
      </GuestMessage>
    );
  }

  return (
    <GuestMessage
      title="Could not open this channel"
      body="The server did not answer. Check your connection and try again."
    >
      <Button
        type="button"
        variant="outline"
        size="pill"
        onClick={retry}
        className="mt-8 w-full lg:w-50"
      >
        Try again
      </Button>
    </GuestMessage>
  );
}
