import type { types } from 'mediasoup';
import { logger } from '../../lib/log';
import { notifications } from '../notifications';
import type { Room } from './room';

const log = logger('media');

export interface OpusPacket {
  payload: Buffer;
  /** RTP time at 48 kHz: 32 bits, wrapping, with a random start for every producer. */
  timestamp: number;
}

export interface TapHandlers {
  onPacket(packet: OpusPacket): void;
  /** The tap ended by itself; nothing more arrives, and the broadcast is unaffected. */
  onFailure(): void;
}

export interface ChannelTap {
  close(): void;
}

/** Undefined for anything too short to be what its own header says it is. */
export function parseRtp(packet: Buffer): OpusPacket | undefined {
  if (packet.length < 12) {
    return undefined;
  }
  const first = packet.readUInt8(0);
  let start = 12 + (first & 0x0f) * 4;
  if (first & 0x10) {
    if (packet.length < start + 4) {
      return undefined;
    }
    start += 4 + packet.readUInt16BE(start + 2) * 4;
  }
  const end = packet.length - (first & 0x20 ? packet.readUInt8(packet.length - 1) : 0);
  return start < end
    ? { payload: packet.subarray(start, end), timestamp: packet.readUInt32BE(4) }
    : undefined;
}

/**
 * Reads a channel's audio inside this process, over a direct transport that belongs to no
 * peer: listener counts, swap windows and idle teardown are all derived from peers, so a
 * tap is invisible to them.
 *
 * It follows whichever producer is the channel's own. During a handover that is the
 * outgoing one until the swap is promoted, and a returning speaker's new producer is picked
 * up the same way.
 */
export function openTap(
  channel: { eventId: number; channelId: number },
  roomOf: () => Room | undefined,
  handlers: TapHandlers,
): ChannelTap {
  let closed = false;
  let producerId: string | null = null;
  let transport: types.DirectTransport | null = null;

  const detach = () => {
    transport?.close();
    transport = null;
    producerId = null;
  };

  const close = () => {
    closed = true;
    unsubscribe();
    detach();
  };

  const attach = async (room: Room, producer: types.Producer) => {
    producerId = producer.id;
    const opened = await room.router.createDirectTransport();
    // Another producer, or a close, may have arrived during either await.
    const superseded = () => closed || producerId !== producer.id || producer.closed;
    if (superseded()) {
      opened.close();
      return;
    }
    transport = opened;
    const consumer = await opened.consume({
      producerId: producer.id,
      rtpCapabilities: room.router.rtpCapabilities,
    });
    consumer.on('rtp', (rtp: Buffer) => {
      const packet = superseded() ? undefined : parseRtp(rtp);
      if (packet) {
        handlers.onPacket(packet);
      }
    });
  };

  const follow = () => {
    const room = roomOf();
    const producer = room?.producer(channel.channelId);
    if (!room || !producer || producer.closed) {
      detach();
      return;
    }
    if (producer.id === producerId) {
      return;
    }
    detach();
    attach(room, producer).catch((cause: unknown) => {
      // A producer or a room that went away mid-attach is not a failure of the tap.
      if (closed || producerId !== producer.id || producer.closed) {
        return;
      }
      log.error({ err: cause, ...channel }, 'could not read the audio of a channel');
      close();
      handlers.onFailure();
    });
  };

  const unsubscribe = notifications.subscribe((notification) => {
    if (
      (notification.type === 'producer-opened' || notification.type === 'producer-closed') &&
      notification.channelId === channel.channelId
    ) {
      follow();
    }
  });
  follow();

  return { close };
}
