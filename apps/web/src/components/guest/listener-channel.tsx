import { socketMessage } from '@hallspeak/client-core/socket';
import type { components } from '@hallspeak/contract/openapi';
import { Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useEnterEventSession } from '@/components/guest/event-session-provider';
import { GuestMessage, GuestMessageAction } from '@/components/guest/guest-message';
import { ListenerRoom } from '@/components/guest/listener-room';
import { visitStatus } from '@/lib/guest-channel-status';

type PublicChannelView = components['schemas']['PublicChannelView'];

/** Mount it keyed by channel: whether the join was answered belongs to one visit. */
export function ListenerChannel({ view }: { view: PublicChannelView }) {
  const [joined, setJoined] = useState(false);
  const [joinFailed, setJoinFailed] = useState(false);
  const { status, error, hasConnected, channelStatuses, socket, joinChannel, leaveChannel } =
    useEnterEventSession();
  const slug = view.channel.slug;

  // A speaker is already in its channel room from the handshake; a listener has to ask.
  useEffect(() => {
    if (!socket || status !== 'connected') {
      return;
    }
    let cancelled = false;
    void joinChannel(slug, view.channel.online).then(
      () => {
        if (!cancelled) {
          setJoined(true);
        }
      },
      () => {
        if (!cancelled) {
          setJoinFailed(true);
        }
      },
    );
    return () => {
      cancelled = true;
      // A replaced socket rejects its pending join before this runs, and that failure says
      // nothing about the connection that follows.
      setJoinFailed(false);
      leaveChannel(slug);
    };
  }, [socket, status, slug, view.channel.online, joinChannel, leaveChannel]);

  if (joinFailed) {
    return (
      <GuestMessage
        title="Could not join this channel"
        body="Its status could not be confirmed. Go back to the channel list and try again."
      >
        <GuestMessageAction link={<Link to="/events/$pin" params={{ pin: view.event.pin }} />}>
          Back to channels
        </GuestMessageAction>
      </GuestMessage>
    );
  }

  const currentStatus = visitStatus({
    held: channelStatuses[slug],
    httpOnline: view.channel.online,
    joined,
  });

  return (
    <ListenerRoom
      eventName={view.event.name}
      pin={view.event.pin}
      channel={view.channel}
      live={currentStatus.online}
      muted={currentStatus.muted}
      voice={currentStatus.voice ?? null}
      producerId={currentStatus.producerId}
      incomingProducerId={currentStatus.incomingProducerId}
      closeReason={currentStatus.reason}
      status={status}
      hasConnected={hasConnected}
      socketError={error ? socketMessage(error) : null}
    />
  );
}
