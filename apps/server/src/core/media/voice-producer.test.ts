import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listenerHistory } from '../listener-history';
import { type Notification, notifications } from '../notifications';
import { presence } from '../presence';
import {
  activeRooms,
  channelStatus,
  consume,
  createTransport,
  listenerCount,
  openVoiceProducer,
  releasePeer,
  resumeConsumer,
  setChannelHidden,
  voiceDemand,
} from './index';
import { failWorker, goLive, packetsSentTo, startFakeMedia } from './testing';

const EVENT = 1;
const SOURCE = 10;
const VOICE = { eventId: EVENT, channelId: 11, slug: 'english' };

let stopMedia: () => Promise<void>;
let facts: Notification[];
let unsubscribe: () => void;

beforeEach(async () => {
  stopMedia = await startFakeMedia({ graceMs: 20 });
  facts = [];
  unsubscribe = notifications.subscribe((notification) => facts.push(notification));
  await goLive({ eventId: EVENT, socketId: 'speaker', channelId: SOURCE, slug: 'original' });
});

afterEach(async () => {
  unsubscribe();
  await stopMedia();
  presence.releaseChannel(SOURCE);
});

async function listen(socketId: string, listenIn = false) {
  const ctx = { eventId: EVENT, socketId };
  await createTransport(ctx, 'recv', { create: false });
  const { consumerId } = await consume(ctx, {
    channelId: VOICE.channelId,
    rtpCapabilities: {},
    listenIn,
  });
  await resumeConsumer(ctx, consumerId);
}

const status = () => channelStatus(EVENT, VOICE.channelId);
const typesFor = (channelId: number) =>
  facts
    .filter((fact) => 'channelId' in fact && fact.channelId === channelId)
    .map(({ type }) => type);

describe('a producer the server feeds', () => {
  it('puts the channel on air like any other', async () => {
    const voice = await openVoiceProducer(VOICE, { paused: false });

    expect(status()).toMatchObject({ online: true, muted: false });
    expect(typesFor(VOICE.channelId)).toEqual(['producer-opened']);

    voice.close('ended');
    expect(voice.closed).toBe(true);
    expect(status().online).toBe(false);
    expect(facts.at(-1)).toMatchObject({ type: 'producer-closed', reason: 'ended' });
  });

  it('is muted and unmuted, once for each change', async () => {
    const voice = await openVoiceProducer(VOICE, { paused: true });
    expect(status().muted).toBe(true);

    await voice.setPaused(false);
    await voice.setPaused(false);
    expect(status().muted).toBe(false);
    await voice.setPaused(true);

    expect(typesFor(VOICE.channelId)).toEqual([
      'producer-opened',
      'producer-resumed',
      'producer-paused',
    ]);
  });

  it('numbers its packets evenly and sends none while muted or closed', async () => {
    const voice = await openVoiceProducer(VOICE, { paused: false });
    const producerId = status().producerId ?? '';
    for (let index = 0; index < 4; index += 1) {
      voice.send(Uint8Array.of(index));
    }
    await voice.setPaused(true);
    voice.send(Uint8Array.of(9));
    voice.close('ended');
    voice.send(Uint8Array.of(9));

    const packets = packetsSentTo(producerId);
    expect(packets.map((packet) => packet.at(-1))).toEqual([0, 1, 2, 3]);
    const sequence = packets.map((packet) => packet.readUInt16BE(2));
    const time = packets.map((packet) => packet.readUInt32BE(4));
    for (let index = 1; index < packets.length; index += 1) {
      expect(((sequence[index] ?? 0) - (sequence[index - 1] ?? 0)) & 0xffff).toBe(1);
      expect(((time[index] ?? 0) - (time[index - 1] ?? 0)) >>> 0).toBe(960);
    }
    expect(packets[0]?.readUInt8(1)).toBe(0x80 | 111);
    expect(packets[1]?.readUInt8(1)).toBe(111);
  });

  it('counts guests, and tells listening in apart from them', async () => {
    await openVoiceProducer(VOICE, { paused: false });
    expect(voiceDemand(VOICE)).toEqual({ guests: 0, listenIns: 0 });

    await listen('control', true);
    expect(voiceDemand(VOICE)).toEqual({ guests: 0, listenIns: 1 });
    expect(listenerCount(EVENT, VOICE.channelId)).toBe(0);

    await listen('guest');
    expect(voiceDemand(VOICE)).toEqual({ guests: 1, listenIns: 1 });
    expect(listenerCount(EVENT, VOICE.channelId)).toBe(1);

    releasePeer(EVENT, 'guest');
    expect(voiceDemand(VOICE)).toEqual({ guests: 0, listenIns: 1 });
    expect(listenerCount(EVENT, VOICE.channelId)).toBe(0);
  });

  it('reports a change in demand at once', async () => {
    await openVoiceProducer(VOICE, { paused: false });
    const changes = () => facts.filter(({ type }) => type === 'voice-demand-changed').length;

    await listen('guest');
    expect(changes()).toBe(1);
    releasePeer(EVENT, 'guest');
    expect(changes()).toBe(2);
  });

  it('keeps the control page listening when the channel is hidden from guests', async () => {
    await openVoiceProducer(VOICE, { paused: false });
    await listen('control', true);
    await listen('guest');

    setChannelHidden(VOICE, true);

    expect(voiceDemand(VOICE)).toEqual({ guests: 0, listenIns: 1 });
  });

  it('forgets the audience of a broadcast that ended, and keeps it across a drop', async () => {
    const forget = vi.spyOn(listenerHistory, 'forgetChannel');
    const dropped = await openVoiceProducer(VOICE, { paused: false });
    dropped.close('dropped');
    expect(forget).not.toHaveBeenCalled();

    const ended = await openVoiceProducer(VOICE, { paused: false });
    ended.close('ended');
    expect(forget).toHaveBeenCalledWith(EVENT, VOICE.channelId);
    forget.mockRestore();
  });

  it('is closed with its room, which goes once source and voice are gone', async () => {
    const voice = await openVoiceProducer(VOICE, { paused: false });
    releasePeer(EVENT, 'speaker');
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(activeRooms()).toHaveLength(1);

    voice.close('ended');
    await vi.waitFor(() => expect(activeRooms()).toEqual([]));
  });

  it('closes when the worker dies', async () => {
    const voice = await openVoiceProducer(VOICE, { paused: false });

    failWorker();

    await vi.waitFor(() => expect(voice.closed).toBe(true));
  });

  it('is refused when nothing is on air at the event', async () => {
    await expect(openVoiceProducer({ ...VOICE, eventId: 99 }, { paused: false })).rejects.toThrow();
  });
});
