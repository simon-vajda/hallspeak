import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handover } from '../handover';
import { presence } from '../presence';
import {
  activeRooms,
  type ChannelTap,
  channelStatus,
  closeProducer,
  consume,
  createTransport,
  listenerCount,
  type OpusPacket,
  releasePeer,
  resumeConsumer,
  tapChannel,
} from './index';
import { parseRtp } from './tap';
import { fakeMediaControls, goLive, sendRtp, startFakeMedia, tappedProducers } from './testing';

const EVENT = 1;
const CHANNEL = 10;
const channel = { eventId: EVENT, channelId: CHANNEL };

function rtp(
  payload: number[],
  options: { timestamp?: number; csrc?: number; extension?: number; padding?: number } = {},
): Buffer {
  const { timestamp = 960, csrc = 0, extension, padding = 0 } = options;
  const header = Buffer.alloc(12 + csrc * 4);
  header.writeUInt8(0x80 | csrc | (extension === undefined ? 0 : 0x10) | (padding ? 0x20 : 0), 0);
  header.writeUInt32BE(timestamp, 4);
  const extensions = Buffer.alloc(extension === undefined ? 0 : 4 + extension * 4, 0xee);
  if (extension !== undefined) {
    extensions.writeUInt16BE(extension, 2);
  }
  const pad = Buffer.alloc(padding);
  if (padding) {
    pad.writeUInt8(padding, padding - 1);
  }
  return Buffer.concat([header, extensions, Buffer.from(payload), pad]);
}

let stopMedia: () => Promise<void>;
let taps: ChannelTap[];
let packets: OpusPacket[];
let failures: number;

beforeEach(async () => {
  stopMedia = await startFakeMedia({ graceMs: 20 });
  taps = [];
  packets = [];
  failures = 0;
});

afterEach(async () => {
  for (const tap of taps) {
    tap.close();
  }
  await stopMedia();
  handover.forgetChannel(CHANNEL);
  presence.releaseChannel(CHANNEL);
});

const live = (socketId = 'speaker-a', sessionId = 'studio-a') =>
  goLive({ ...channel, socketId, sessionId, slug: 'original' });

async function open() {
  const tap = tapChannel(channel, {
    onPacket: (packet) => packets.push(packet),
    onFailure: () => {
      failures += 1;
    },
  });
  taps.push(tap);
  await settle();
  return tap;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function listen(socketId: string) {
  await createTransport({ eventId: EVENT, socketId }, 'recv', { create: false });
  const { consumerId } = await consume(
    { eventId: EVENT, socketId },
    { channelId: CHANNEL, rtpCapabilities: {} },
  );
  await resumeConsumer({ eventId: EVENT, socketId }, consumerId);
}

describe('parseRtp', () => {
  it.each([
    ['plain', {}],
    ['padding', { padding: 5 }],
    ['a header extension', { extension: 2 }],
    ['contributing sources', { csrc: 3 }],
    ['all of them', { padding: 1, extension: 1, csrc: 15 }],
  ])('finds the payload with %s', (_, options) => {
    const packet = parseRtp(rtp([1, 2, 3], { ...options, timestamp: 0xffffffff }));

    expect([...(packet?.payload ?? [])]).toEqual([1, 2, 3]);
    expect(packet?.timestamp).toBe(0xffffffff);
  });

  it('refuses a packet shorter than its header says', () => {
    expect(parseRtp(Buffer.alloc(5))).toBeUndefined();
    expect(parseRtp(rtp([]))).toBeUndefined();
    expect(parseRtp(rtp([], { extension: 1 }).subarray(0, 13))).toBeUndefined();
    expect(parseRtp(rtp([1, 2], { extension: 9 }).subarray(0, 20))).toBeUndefined();
  });
});

describe('a tap', () => {
  it('delivers the channel’s packets until it is closed', async () => {
    const { producerId } = await live();
    const tap = await open();

    sendRtp(producerId, rtp([7], { timestamp: 4800 }));
    tap.close();
    sendRtp(producerId, rtp([8]));

    expect(packets).toEqual([{ payload: Buffer.from([7]), timestamp: 4800 }]);
    expect(tappedProducers()).toEqual([]);
  });

  it('changes neither the count, the status nor the idle teardown', async () => {
    const { producerId } = await live();
    await listen('guest');
    const before = { count: listenerCount(EVENT, CHANNEL), status: channelStatus(EVENT, CHANNEL) };

    await open();

    expect({
      count: listenerCount(EVENT, CHANNEL),
      status: channelStatus(EVENT, CHANNEL),
    }).toEqual(before);
    await closeProducer(
      { eventId: EVENT, socketId: 'speaker-a', sessionId: 'studio-a' },
      CHANNEL,
      producerId,
    );
    releasePeer(EVENT, 'speaker-a');
    releasePeer(EVENT, 'guest');
    await vi.waitFor(() => expect(activeRooms()).toEqual([]));
  });

  it('attaches to a channel that goes on air later, and to its next producer', async () => {
    await open();
    expect(tappedProducers()).toEqual([]);

    const first = await live();
    await settle();
    expect(tappedProducers()).toEqual([first.producerId]);

    releasePeer(EVENT, 'speaker-a');
    expect(tappedProducers()).toEqual([]);

    const second = await live('speaker-a-again');
    await settle();
    expect(tappedProducers()).toEqual([second.producerId]);
  });

  it('stays with the outgoing interpreter until the swap is promoted', async () => {
    const outgoing = await live();
    await listen('guest');
    await open();
    const colleague = { ...channel, sessionId: 'studio-b', socketId: 'speaker-b' };
    presence.registerStudio(colleague);
    handover.request(colleague);
    handover.confirm(
      { ...channel, sessionId: 'studio-a', socketId: 'speaker-a' },
      outgoing.producerId,
    );

    const incoming = await live('speaker-b', 'studio-b');
    await settle();
    expect(tappedProducers()).toEqual([outgoing.producerId]);

    releasePeer(EVENT, 'guest');
    await settle();
    expect(tappedProducers()).toEqual([incoming.producerId]);
    presence.release('speaker-b');
  });

  it('ends itself when it cannot attach, and leaves the broadcast alone', async () => {
    await live();
    fakeMediaControls.failTap = true;

    await open();

    expect(failures).toBe(1);
    expect(channelStatus(EVENT, CHANNEL).online).toBe(true);
    fakeMediaControls.failTap = false;
    await live('speaker-a-again');
    await settle();
    expect(tappedProducers()).toEqual([]);
  });

  it('leaves nothing open when it is closed while attaching', async () => {
    await live();
    const tap = tapChannel(channel, { onPacket: () => {}, onFailure: () => {} });

    tap.close();
    await settle();

    expect(tappedProducers()).toEqual([]);
  });
});
