import {
  type ChannelStatus,
  type ChannelStatusEntry,
  channelStatusFromHttp,
} from '@hallspeak/client-core/channel';

/**
 * The server announces a broadcast opening or closing to the whole event, but a mute only to
 * guests inside the channel. A status held from an earlier visit is therefore still right about
 * liveness and may be wrong about mute, so mute stays unknown until this visit's join is
 * answered. The close reason belongs to the visit that saw the close.
 */
export function visitStatus({
  held,
  httpOnline,
  joined,
}: {
  held: ChannelStatusEntry | undefined;
  httpOnline: boolean;
  joined: boolean;
}): ChannelStatus {
  if (!held) {
    return channelStatusFromHttp(httpOnline);
  }
  if (joined) {
    return held;
  }
  return {
    ...channelStatusFromHttp(held.online),
    producerId: held.producerId,
    incomingProducerId: held.incomingProducerId,
  };
}

/** Revision 0 means no change was announced on this connection, so HTTP is the fresher answer. */
export function listedOnline(held: ChannelStatusEntry | undefined, httpOnline: boolean): boolean {
  return held !== undefined && held.revision > 0 ? held.online : httpOnline;
}
