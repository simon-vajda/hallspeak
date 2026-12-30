import { randomInt } from 'node:crypto';
import type { types } from 'mediasoup';
import type { Room } from './room';

const PAYLOAD_TYPE = 111;
/** 20 ms at the 48 kHz clock RTP uses for Opus, whatever rate the sound was encoded from. */
const TICKS_PER_PACKET = 960;

export interface VoiceFeed {
  producer: types.Producer;
  /** One 20 ms Opus packet. Nothing leaves while the producer is muted or closed. */
  send(payload: Uint8Array): void;
}

/** A producer fed by this process instead of a browser, on a transport that belongs to no peer. */
export async function openVoiceFeed(
  room: Room,
  options: { paused: boolean; appData: types.AppData },
): Promise<VoiceFeed> {
  const transport = await room.router.createDirectTransport();
  const ssrc = randomInt(1, 0xffffffff);
  let producer: types.Producer;
  try {
    producer = await transport.produce({
      kind: 'audio',
      paused: options.paused,
      appData: options.appData,
      rtpParameters: {
        codecs: [
          {
            mimeType: 'audio/opus',
            payloadType: PAYLOAD_TYPE,
            clockRate: 48_000,
            channels: 2,
            parameters: { useinbandfec: 1, stereo: 0, 'sprop-stereo': 0 },
          },
        ],
        encodings: [{ ssrc }],
      },
    });
  } catch (cause) {
    transport.close();
    throw cause;
  }
  producer.observer.once('close', () => transport.close());

  let sequence = randomInt(0x10000);
  let timestamp = randomInt(0xffffffff);
  let first = true;
  return {
    producer,
    send(payload) {
      if (producer.closed || producer.paused) {
        return;
      }
      const packet = Buffer.alloc(12 + payload.length);
      packet.writeUInt8(0x80, 0);
      packet.writeUInt8((first ? 0x80 : 0) | PAYLOAD_TYPE, 1);
      packet.writeUInt16BE(sequence, 2);
      packet.writeUInt32BE(timestamp, 4);
      packet.writeUInt32BE(ssrc, 8);
      packet.set(payload, 12);
      producer.send(packet);
      first = false;
      sequence = (sequence + 1) & 0xffff;
      timestamp = (timestamp + TICKS_PER_PACKET) >>> 0;
    },
  };
}
