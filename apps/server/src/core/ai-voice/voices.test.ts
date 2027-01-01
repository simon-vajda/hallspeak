import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../db/client';
import { createTestDb } from '../../db/testing';
import { createChannel, deleteChannel, getChannelById, updateChannel } from '../channels.service';
import { createEvent } from '../events.service';
import { handover } from '../handover';
import { listenerHistory } from '../listener-history';
import {
  channelStatus,
  closeConsumer,
  closeProducer,
  consume,
  createTransport,
  isOnline,
  listenerCount,
  pauseProducer,
  releasePeer,
  resumeConsumer,
  resumeProducer,
  revokeChannel,
} from '../media';
import {
  failWorker,
  fakeMediaControls,
  goLive,
  packetsSentTo,
  sendRtp,
  startFakeMedia,
  tappedProducers,
} from '../media/testing';
import { type Notification, notifications } from '../notifications';
import { presence } from '../presence';
import { voiceStartedAt } from './on-air';
import type { AiVoiceProvider, VoiceFailure, VoiceSessionOptions } from './provider';
import { AiVoices } from './voices';

/** One byte stands for the level of 20 ms of sound, so a test can follow what goes where. */
const LEVEL = vi.hoisted(() => 300);
const codec = vi.hoisted(() => ({ broken: false, loads: 0 }));
vi.mock('./opus', () => ({
  FRAME_SAMPLES: 480,
  VOICE_RATE: 24_000,
  openSourceDecoder: async () => {
    codec.loads += 1;
    if (codec.broken) {
      throw new Error('no codec');
    }
    return {
      push: ({ payload }: { payload: Buffer }) =>
        new Int16Array(320).fill((payload[0] as number) * LEVEL),
      free: () => {},
    };
  },
  openVoiceEncoder: async () => ({
    encode: (frame: Int16Array) => Uint8Array.of((frame[0] as number) / LEVEL),
    free: () => {},
  }),
}));

const SECOND = 1_000;
const MINUTE = 60 * SECOND;

class FakeSession {
  open = true;
  written: number[] = [];
  constructor(readonly options: VoiceSessionOptions) {}
  write = (sound: Int16Array) => {
    this.written.push((sound[0] as number) / LEVEL);
  };
  close = () => {
    this.open = false;
  };
  ready = () => this.options.onReady();
  /** Speech of one level, in the quarter seconds the provider sends. */
  speak(level: number, ms = 250) {
    for (let sent = 0; sent < ms; sent += 250) {
      this.options.onSound(new Int16Array(6_000).fill(level * LEVEL));
    }
  }
  hears(final: string) {
    const none = { final: '', tail: '' };
    this.options.onWords({ original: { final, tail: '' }, translation: none, language: null });
  }
  fail(failure: VoiceFailure) {
    this.open = false;
    this.options.onFailure(failure);
  }
  get heardSpeech() {
    return this.written.filter((level) => level > 0);
  }
}

interface Speaker {
  producerId: string;
  socketId: string;
}

let db: Db;
let cleanup: () => void;
let stopMedia: () => Promise<void>;
let unsubscribe: () => void;
let eventId: number;
let sourceId: number;
let englishId: number;
let key: string | null;
let opened: FakeSession[];
let voices: AiVoices;
let published: Notification[];

const running = () => opened.filter((session) => session.open);
const latest = () => opened.at(-1) as FakeSession;
const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const control = (channelId = englishId) => voices.status(channelId)?.control;
const guest = (channelId = englishId) => voices.status(channelId)?.guest;
const producerOf = (channelId = englishId) =>
  channelStatus(eventId, channelId).producerId as string;
const heardIn = (producerId: string) =>
  packetsSentTo(producerId)
    .map((packet) => packet[12] as number)
    .filter((level) => level > 0);
const inOrder = (levels: number[]) => levels.filter((level, at) => level !== levels[at - 1]);

function startVoices() {
  const provider: AiVoiceProvider = {
    checkKey: async () => 'accepted',
    languages: ['en'],
    presetVoices: async () => [],
    openSession: (options) => {
      const session = new FakeSession(options);
      opened.push(session);
      return session;
    },
  };
  return new AiVoices({
    db,
    key: () => (key === null ? null : { provider: 'gemini', apiKey: key }),
    providers: { gemini: provider },
  });
}

function addVoice(slug: string, targetLanguage = 'en') {
  const aiVoice = { sourceChannelId: sourceId, targetLanguage, voice: 'Kore' };
  return createChannel(db, eventId, { slug, name: slug, enabled: true, kind: 'ai_voice', aiVoice })
    .id;
}

beforeEach(async () => {
  vi.useFakeTimers();
  ({ db, cleanup } = createTestDb());
  stopMedia = await startFakeMedia();
  eventId = createEvent(db, { name: 'Sunday', enabled: true }).id;
  sourceId = createChannel(db, eventId, { slug: 'source', name: 'Source', enabled: true }).id;
  englishId = addVoice('english');
  key = 'key-1';
  opened = [];
  codec.broken = false;
  codec.loads = 0;
  published = [];
  unsubscribe = notifications.subscribe((notification) => published.push(notification));
  voices = startVoices();
});

afterEach(async () => {
  voices.close();
  expect(running()).toEqual([]);
  unsubscribe();
  await stopMedia();
  handover.forgetChannel(sourceId);
  presence.releaseChannel(sourceId);
  for (const { socketId } of presence.studios(sourceId)) {
    presence.release(socketId);
  }
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
  cleanup();
});

async function sourceOnAir(socketId = 'speaker'): Promise<Speaker> {
  const { producerId } = await goLive({ eventId, socketId, channelId: sourceId, slug: 'source' });
  await pass();
  return { producerId, socketId };
}
const media = (socketId: string) => ({ eventId, socketId, sessionId: `${socketId}-studio` });
const act = async (change: Promise<unknown>) => {
  await change;
  await pass();
};
const muteSource = (speaker: Speaker) =>
  act(pauseProducer(media(speaker.socketId), sourceId, speaker.producerId));
const unmuteSource = (speaker: Speaker) =>
  act(resumeProducer(media(speaker.socketId), sourceId, speaker.producerId));
const endSource = async (speaker: Speaker) => {
  await act(closeProducer(media(speaker.socketId), sourceId, speaker.producerId));
  await dropSource(speaker);
};
const dropSource = async (speaker: Speaker) => {
  releasePeer(eventId, speaker.socketId);
  presence.releaseChannel(sourceId);
  await pass();
};

async function listen(socketId = 'guest', channelId = englishId, listenIn = false) {
  const ctx = { eventId, socketId };
  await createTransport(ctx, 'recv', { create: false });
  const { consumerId } = await consume(ctx, { channelId, rtpCapabilities: {}, listenIn });
  await resumeConsumer(ctx, consumerId);
  await pass();
  return async () => {
    await closeConsumer(ctx, consumerId);
    await pass();
  };
}

let clock = 0;
/** The speaker's browser, sending 20 ms at a time. */
async function say(speaker: Speaker, level: number, ms: number) {
  for (let sent = 0; sent < ms; sent += 20) {
    clock += 960;
    const packet = Buffer.alloc(13);
    packet.writeUInt8(0x80, 0);
    packet.writeUInt32BE(clock >>> 0, 4);
    packet.writeUInt8(level, 12);
    sendRtp(speaker.producerId, packet);
    await pass(20);
  }
}

/** On air with one guest, and the first translated words spoken. */
async function speaking() {
  const source = await sourceOnAir();
  const stop = await listen();
  const session = latest();
  session.ready();
  await say(source, 9, 100);
  session.speak(1);
  await pass(400);
  expect(control()).toEqual({ state: 'speaking' });
  return { source, session, stop, producerId: producerOf() };
}

describe('when a voice is on air', () => {
  it('follows its source without a session while nobody listens', async () => {
    expect(control()).toEqual({ state: 'off_air' });
    expect(isOnline(eventId, englishId)).toBe(false);

    const source = await sourceOnAir();
    expect(isOnline(eventId, englishId)).toBe(true);
    expect(control()).toEqual({ state: 'ready' });
    await pass(2 * 60 * MINUTE);
    expect(opened).toEqual([]);

    await endSource(source);
    expect(isOnline(eventId, englishId)).toBe(false);
    expect(control()).toEqual({ state: 'off_air' });
  });

  it('starts at once when it is created or enabled beside a running source', async () => {
    await sourceOnAir();
    const germanId = addVoice('german', 'de');
    notifications.publish({ type: 'channels-changed', eventId });
    await pass();
    expect(isOnline(eventId, germanId)).toBe(true);

    updateChannel(db, germanId, { enabled: false });
    revokeChannel(eventId, germanId, 'access_revoked');
    notifications.publish({ type: 'channels-changed', eventId });
    await pass();
    expect(isOnline(eventId, germanId)).toBe(false);

    updateChannel(db, germanId, { enabled: true });
    notifications.publish({ type: 'channels-changed', eventId });
    await pass();
    expect(isOnline(eventId, germanId)).toBe(true);
  });

  it('does not come back between a revocation and the write that follows it', async () => {
    await sourceOnAir();
    published = [];
    revokeChannel(eventId, englishId, 'access_revoked');
    deleteChannel(db, englishId);
    notifications.publish({ type: 'channels-changed', eventId });
    await pass(5 * SECOND);

    expect(published.some(({ type }) => type === 'producer-opened')).toBe(false);
    expect(voices.status(englishId)).toBeUndefined();
  });

  it('goes off air with a deleted source and waits for another one', async () => {
    const { session } = await speaking();
    revokeChannel(eventId, sourceId, 'access_revoked');
    deleteChannel(db, sourceId);
    notifications.publish({ type: 'channels-changed', eventId });
    await pass();

    expect(session.open).toBe(false);
    expect(isOnline(eventId, englishId)).toBe(false);
    expect(control()).toEqual({ state: 'no_source' });
  });

  it('survives a dead media worker', async () => {
    await speaking();
    failWorker();
    await pass(5 * SECOND);

    expect(running()).toEqual([]);
    expect(control()).toEqual({ state: 'off_air' });
  });

  it('says why it stopped, so that guests wait for a source that dropped', async () => {
    const reasons = () =>
      published.flatMap((fact) =>
        fact.type === 'producer-closed' && fact.channelId === englishId ? [fact.reason] : [],
      );
    await dropSource(await sourceOnAir());
    await endSource(await sourceOnAir());
    expect(reasons()).toEqual(['dropped', 'ended']);
  });

  it('keeps its on-air start when the source is back within 30 s', async () => {
    const start = Date.now();
    await dropSource(await sourceOnAir());
    expect(voiceStartedAt(englishId)).toBeUndefined();
    await pass(29 * SECOND);
    const second = await sourceOnAir();
    expect(voiceStartedAt(englishId)).toBe(start);

    await dropSource(second);
    await pass(31 * SECOND);
    const third = await sourceOnAir();
    expect(voiceStartedAt(englishId)).toBe(Date.now());

    await endSource(third);
    await pass(SECOND);
    await sourceOnAir();
    expect(voiceStartedAt(englishId)).toBe(Date.now());
  });

  it('draws its audience from its own on-air start, as it has no claim', async () => {
    await sourceOnAir();
    await pass(10 * SECOND);
    await listen();
    await pass(2 * SECOND);
    const points = listenerHistory.snapshot(eventId, englishId, 1);
    expect(points?.map(({ count }) => count)).toEqual([0, 1]);
    expect(points?.[0]?.ageMs).toBe(12 * SECOND);
  });
});

describe('when a session is open', () => {
  it('starts with the first guest and gets the setup of the channel', async () => {
    await sourceOnAir();
    await listen();

    expect(running()).toHaveLength(1);
    expect(latest().options).toMatchObject({
      apiKey: 'key-1',
      targetLanguage: 'en',
      voice: 'Kore',
      context: null,
    });
    expect(control()).toEqual({ state: 'starting' });
    expect(guest()).toBe('starting');
  });

  it('starts for a listen-in, which is no guest and ends at once', async () => {
    await sourceOnAir();
    const stop = await listen('operator', englishId, true);
    expect(running()).toHaveLength(1);
    expect(listenerCount(eventId, englishId)).toBe(0);

    await stop();
    expect(running()).toEqual([]);
    expect(control()).toEqual({ state: 'ready' });
  });

  it('waits 20 s for the next guest', async () => {
    const { stop, session } = await speaking();
    await stop();
    await pass(15 * SECOND);
    const stopAgain = await listen('another');
    await pass(MINUTE);
    expect(running()).toEqual([session]);

    await stopAgain();
    await pass(19 * SECOND);
    expect(running()).toEqual([session]);
    await pass(SECOND);
    expect(running()).toEqual([]);
    expect(control()).toEqual({ state: 'ready' });
  });

  it('opens one for each channel, even with the same source and language', async () => {
    const secondId = addVoice('english-2');
    await sourceOnAir();
    await listen('one');
    await listen('two', secondId);
    expect(running()).toHaveLength(2);
  });

  it('carries the speaker to the service and the voice to guests', async () => {
    const { source, session, producerId } = await speaking();
    await say(source, 8, 60);
    expect(session.heardSpeech.slice(-3)).toEqual([8, 8, 8]);

    session.speak(2, 500);
    await pass(SECOND);
    expect(inOrder(heardIn(producerId))).toEqual([1, 2]);
  });

  it('keeps the producer and the session across a handover on the source', async () => {
    const { source, session, producerId } = await speaking();
    const second = { eventId, channelId: sourceId, sessionId: 'second-studio', socketId: 'second' };
    presence.registerStudio(second);
    handover.request(second);
    const first = { ...second, sessionId: 'speaker-studio', socketId: 'speaker' };
    expect(handover.confirm(first, source.producerId)).toBe('accepted');
    const incoming = await sourceOnAir('second');
    await pass(5 * SECOND);

    expect(producerOf()).toBe(producerId);
    expect(running()).toEqual([session]);
    await say(incoming, 7, 40);
    expect(session.heardSpeech.slice(-2)).toEqual([7, 7]);
  });

  it('opens another one behind the same producer when the setup changes', async () => {
    const { session, producerId } = await speaking();
    updateChannel(db, englishId, {
      aiVoice: { sourceChannelId: sourceId, targetLanguage: 'de', voice: null },
    });
    notifications.publish({ type: 'channels-changed', eventId });
    await pass();

    expect(session.open).toBe(false);
    expect(running()).toHaveLength(1);
    expect(latest().options).toMatchObject({ targetLanguage: 'de', voice: null });
    expect(producerOf()).toBe(producerId);
    expect(control()).toEqual({ state: 'starting' });
  });

  it('skips to the newest part when a long wait ends in one burst', async () => {
    const { session, producerId } = await speaking();
    await pass(8 * SECOND);
    for (let level = 10; level < 50; level += 1) {
      session.speak(level, 1_000);
    }
    await pass(20 * SECOND);
    const heard = inOrder(heardIn(producerId));
    expect(heard[0]).toBe(1);
    expect(heard.at(-1)).toBe(49);
    expect(heard.length).toBeLessThan(15);
  });

  it('closes everything with the server', async () => {
    await speaking();
    voices.close();
    expect(running()).toEqual([]);
    expect(tappedProducers()).toEqual([]);
    expect(isOnline(eventId, englishId)).toBe(false);
  });
});

describe('starting', () => {
  it('ends after 5 s without a word, and the first sound ends the waiting', async () => {
    await sourceOnAir();
    await listen();
    await pass(3 * SECOND);
    latest().ready();
    latest().speak(0, 4_000);
    await pass(4_900);
    expect(control()).toEqual({ state: 'starting' });
    await pass(200);
    expect(control()).toEqual({ state: 'waiting' });
    expect(guest()).toBeNull();

    latest().speak(3);
    await pass();
    expect(control()).toEqual({ state: 'speaking' });
  });

  it('goes on while words were heard and the voice is still to come', async () => {
    await sourceOnAir();
    await listen();
    latest().ready();
    await pass(3 * SECOND);
    latest().hears('Jó reggelt');
    await pass(5 * SECOND);
    expect(control()).toEqual({ state: 'starting' });
    latest().speak(3);
    await pass();
    expect(control()).toEqual({ state: 'speaking' });
  });

  it('passes the words on with the session they belong to', async () => {
    const { session } = await speaking();
    session.hears('Jó reggelt');
    expect(published.filter(({ type }) => type === 'voice-words')).toEqual([
      {
        type: 'voice-words',
        eventId,
        channelId: englishId,
        update: {
          stream: expect.any(Number),
          original: { final: 'Jó reggelt', tail: '' },
          translation: { final: '', tail: '' },
          language: null,
        },
      },
    ]);
  });
});

describe('the operator’s mute', () => {
  it('cuts off at once and drops what was waiting', async () => {
    const { source, session, producerId } = await speaking();
    session.speak(5, 3_000);
    await pass(500);
    const before = heardIn(producerId).length;
    voices.setMuted(englishId, true);
    await pass();
    expect(channelStatus(eventId, englishId).muted).toBe(true);
    expect(control()).toEqual({ state: 'voice_muted' });

    await say(source, 9, SECOND);
    session.speak(6);
    await pass(5 * SECOND);
    voices.setMuted(englishId, false);
    await pass(5 * SECOND);
    expect(heardIn(producerId)).toHaveLength(before);
  });

  it('continues in the same session, and hears nothing of the speaker until then', async () => {
    const { source, session } = await speaking();
    const heard = session.heardSpeech.length;
    voices.setMuted(englishId, true);
    await pass();
    await say(source, 9, 30 * SECOND);
    expect(session.heardSpeech).toHaveLength(heard);

    const silence = session.written.length;
    await say(source, 9, SECOND);
    expect(session.written).toHaveLength(silence);

    voices.setMuted(englishId, false);
    await pass();
    await say(source, 9, 100);
    expect(running()).toEqual([session]);
    expect(session.heardSpeech.length).toBeGreaterThan(heard);
    expect(control()).toEqual({ state: 'speaking' });
  });

  it('gives the session up after 10 minutes', async () => {
    const { session } = await speaking();
    voices.setMuted(englishId, true);
    await pass(9.9 * MINUTE);
    expect(session.open).toBe(true);
    await pass(1.1 * MINUTE);
    expect(running()).toEqual([]);

    voices.setMuted(englishId, false);
    await pass();
    expect(running()).toHaveLength(1);
    expect(latest()).not.toBe(session);
    expect(control()).toEqual({ state: 'starting' });
  });

  it('outlasts the broadcast and a restart', async () => {
    const source = await sourceOnAir();
    voices.setMuted(englishId, true);
    await pass();
    await endSource(source);
    await sourceOnAir();
    expect(channelStatus(eventId, englishId)).toMatchObject({ online: true, muted: true });

    voices.close();
    voices = startVoices();
    await pass();
    expect(channelStatus(eventId, englishId)).toMatchObject({ online: true, muted: true });
    expect(getChannelById(db, englishId)?.voiceMuted).toBe(true);
  });
});

describe('when the source stops', () => {
  it('says what is waiting before it is muted with its source', async () => {
    const { source, session, producerId } = await speaking();
    session.speak(5, 6_000);
    await muteSource(source);
    expect(control()).toEqual({ state: 'source_muted' });
    expect(channelStatus(eventId, englishId).muted).toBe(false);
    await pass(5 * SECOND);
    expect(channelStatus(eventId, englishId).muted).toBe(false);
    await pass(2 * SECOND);

    expect(channelStatus(eventId, englishId).muted).toBe(true);
    expect(heardIn(producerId).filter((level) => level === 5)).toHaveLength(300);
  });

  it('waits for the last sentence, which silence brings out', async () => {
    const { source, session, producerId } = await speaking();
    await muteSource(source);
    const before = session.written.length;
    await pass(4 * SECOND);
    expect(session.written.slice(before).every((level) => level === 0)).toBe(true);
    expect(session.written.length - before).toBeGreaterThan(35);

    session.speak(4);
    await pass(2 * SECOND);
    expect(heardIn(producerId)).toContain(4);
    expect(channelStatus(eventId, englishId).muted).toBe(true);
    expect(session.open).toBe(true);
  });

  it('gives the voice no more than 10 s', async () => {
    const { source, session } = await speaking();
    await muteSource(source);
    for (let second = 0; second < 10; second += 1) {
      session.speak(4, 1_000);
      expect(channelStatus(eventId, englishId).muted).toBe(false);
      await pass(SECOND);
    }
    expect(channelStatus(eventId, englishId).muted).toBe(true);
  });

  it('finishes before it goes off air', async () => {
    const { source, session, producerId } = await speaking();
    await endSource(source);
    expect(isOnline(eventId, englishId)).toBe(true);
    expect(control()).toEqual({ state: 'speaking' });
    await pass(3 * SECOND);
    session.speak(4);
    await pass(3 * SECOND);

    expect(heardIn(producerId)).toContain(4);
    expect(isOnline(eventId, englishId)).toBe(false);
    expect(session.open).toBe(false);
  });

  it('shows guests nothing of a short reconnect', async () => {
    const { source, session, producerId } = await speaking();
    await dropSource(source);
    await pass(3 * SECOND);
    const back = await sourceOnAir('speaker-again');
    await say(back, 7, 100);
    await pass(20 * SECOND);

    expect(producerOf()).toBe(producerId);
    expect(running()).toEqual([session]);
    expect(session.heardSpeech).toContain(7);
    expect(channelStatus(eventId, englishId).muted).toBe(false);
  });

  it('continues in the same session after its mute', async () => {
    const { source, session } = await speaking();
    await muteSource(source);
    await pass(3 * MINUTE);
    await unmuteSource(source);
    await say(source, 6, 40);
    expect(running()).toEqual([session]);
    expect(session.heardSpeech.slice(-2)).toEqual([6, 6]);
    expect(channelStatus(eventId, englishId).muted).toBe(false);
  });
});

describe('a session that is about to end', () => {
  it('hands over at a pause, sends nothing to both and keeps the order', async () => {
    const { source, session, producerId } = await speaking();
    session.options.onExpiring(50 * SECOND);
    await pass();
    expect(running()).toHaveLength(2);
    const next = latest();
    await say(source, 9, 200);
    next.ready();
    await say(source, 8, 200);
    expect(next.written).toEqual([]);

    await say(source, 0, 300);
    await say(source, 7, 200);
    expect(session.heardSpeech).not.toContain(7);
    expect(next.heardSpeech).toEqual(Array(10).fill(7));

    next.speak(3);
    session.speak(2);
    await pass(3 * SECOND);
    session.speak(2);
    expect(session.open).toBe(true);
    await pass(3 * SECOND);
    expect(running()).toEqual([next]);
    expect(inOrder(heardIn(producerId))).toEqual([1, 2, 3]);
    expect(control()).toEqual({ state: 'speaking' });
  });

  it('hands over 15 s before the end when no pause comes', async () => {
    const { source, session } = await speaking();
    session.options.onExpiring(20 * SECOND);
    await pass();
    const next = latest();
    next.ready();
    await say(source, 9, 4_900);
    expect(next.written).toEqual([]);
    await say(source, 9, 200);
    expect(next.heardSpeech.length).toBeGreaterThan(0);
  });

  it('moves over at once when the service ends it early', async () => {
    const { source, session } = await speaking();
    session.options.onExpiring(50 * SECOND);
    await pass();
    const next = latest();
    next.ready();
    session.fail('temporary');
    await pass();
    expect(control()).toEqual({ state: 'speaking' });
    await say(source, 7, 40);
    expect(next.heardSpeech).toEqual([7, 7]);
  });

  it('tries again when the next one cannot be opened', async () => {
    const { session } = await speaking();
    session.options.onExpiring(50 * SECOND);
    await pass();
    latest().fail('temporary');
    await pass(2 * SECOND);
    expect(running()).toHaveLength(2);
    expect(control()).toEqual({ state: 'speaking' });
  });

  it('hands over after a mute that fell between the notice and the end', async () => {
    const { source, session } = await speaking();
    session.options.onExpiring(50 * SECOND);
    await pass();
    voices.setMuted(englishId, true);
    await pass(5 * SECOND);
    expect(running()).toEqual([session]);

    voices.setMuted(englishId, false);
    await pass();
    expect(running()).toHaveLength(2);
    latest().ready();
    await say(source, 0, 400);
    await say(source, 7, 200);
    expect(session.heardSpeech).not.toContain(7);
    expect(latest().heardSpeech).toContain(7);
  });

  it('hands over when the notice comes while the last sentence is finished', async () => {
    const { source, session } = await speaking();
    await muteSource(source);
    session.options.onExpiring(50 * SECOND);
    await pass(SECOND);
    expect(running()).toEqual([session]);
    await unmuteSource(source);
    expect(running()).toHaveLength(2);
  });

  it('hears the speaker again when the codec failed beside the next one', async () => {
    const { source, session } = await speaking();
    session.options.onExpiring(50 * SECOND);
    await muteSource(source);
    codec.broken = true;
    await unmuteSource(source);
    codec.broken = false;
    await pass(5 * SECOND);
    latest().ready();
    await say(source, 7, 100);
    expect(latest().heardSpeech).toContain(7);
  });

  it('is not replaced while nothing is sent to it', async () => {
    const { session } = await speaking();
    voices.setMuted(englishId, true);
    await pass(MINUTE);
    session.options.onExpiring(50 * SECOND);
    await pass();
    expect(running()).toEqual([]);
    expect(control()).toEqual({ state: 'voice_muted' });
  });
});

describe('failures', () => {
  it('retries after growing delays and starts over once the voice spoke', async () => {
    const { session, producerId } = await speaking();
    session.fail('temporary');
    await pass();
    expect(control()).toEqual({ state: 'interrupted' });
    expect(guest()).toBe('interrupted');

    for (const delay of [1, 2, 4, 8, 16, 30, 30]) {
      const count = opened.length;
      await pass(delay * SECOND - 1);
      expect(opened).toHaveLength(count);
      await pass(1);
      expect(opened).toHaveLength(count + 1);
      expect(control()).toEqual({ state: 'interrupted' });
      latest().fail('temporary');
      await pass();
    }

    await pass(30 * SECOND);
    latest().ready();
    await pass();
    expect(control()).toEqual({ state: 'starting' });
    latest().speak(3);
    latest().fail('temporary');
    await pass(SECOND);
    expect(running()).toHaveLength(1);
    expect(producerOf()).toBe(producerId);
  });

  it('is ready again when the last listener leaves', async () => {
    await sourceOnAir();
    const stop = await listen('operator', englishId, true);
    latest().fail('temporary');
    await pass();
    await stop();
    expect(control()).toEqual({ state: 'ready' });
    await pass(5 * MINUTE);
    expect(opened).toHaveLength(1);
  });

  it('shows a refused key without listeners until another one is saved', async () => {
    await sourceOnAir();
    const stop = await listen('operator', englishId, true);
    latest().fail('key_rejected');
    await pass();
    await stop();
    const refused = { state: 'needs_admin', reason: 'key_rejected' };
    expect(control()).toEqual(refused);
    expect(guest()).toBe('interrupted');
    await pass(30 * SECOND);
    expect(control()).toEqual(refused);

    key = 'key-2';
    notifications.publish({ type: 'ai-voice-key-changed' });
    await pass();
    expect(control()).toEqual({ state: 'ready' });
    await pass(5 * MINUTE);
    expect(opened).toHaveLength(1);
  });

  it('finds out by itself that credit is back, and sends no sound for it', async () => {
    const source = await sourceOnAir();
    const stop = await listen('operator', englishId, true);
    latest().fail('no_credit');
    await pass();
    await stop();

    await pass(MINUTE);
    expect(opened).toHaveLength(2);
    latest().fail('no_credit');
    await pass(MINUTE);
    expect(opened).toHaveLength(3);
    await say(source, 9, 100);
    latest().ready();
    await pass();

    expect(control()).toEqual({ state: 'ready' });
    expect(latest().written).toEqual([]);
    expect(running()).toEqual([]);
    await pass(5 * MINUTE);
    expect(opened).toHaveLength(3);
  });

  it('starts every voice again once one of them gets through', async () => {
    const germanId = addVoice('german', 'de');
    await sourceOnAir();
    await listen('one');
    latest().fail('no_credit');
    await pass(30 * SECOND);
    await listen('two', germanId);
    latest().ready();
    await pass();
    expect(running().map(({ options }) => options.targetLanguage)).toEqual(['de', 'en']);
  });

  it('does not let voices wake each other when credit is refused after the setup', async () => {
    const germanId = addVoice('german', 'de');
    await sourceOnAir();
    await listen('one');
    await listen('two', germanId);
    for (let round = 0; round < 20; round += 1) {
      for (const session of running()) {
        session.ready();
        await pass();
        session.fail('no_credit');
        await pass();
      }
    }
    expect(opened.length).toBeLessThanOrEqual(4);
  });

  it('asks for a key before the event, and starts once there is one', async () => {
    key = null;
    notifications.publish({ type: 'ai-voice-key-changed' });
    await pass();
    expect(control()).toEqual({ state: 'needs_admin', reason: 'no_key' });
    expect(guest()).toBeNull();

    await sourceOnAir();
    await listen();
    expect(opened).toEqual([]);
    expect(guest()).toBe('interrupted');

    key = 'key-1';
    notifications.publish({ type: 'ai-voice-key-changed' });
    await pass();
    expect(running()).toHaveLength(1);
  });

  it('stays on air and tries at the usual pace when the codec cannot load', async () => {
    codec.broken = true;
    await sourceOnAir();
    await listen();
    await pass(500);
    expect(control()).toEqual({ state: 'interrupted' });
    expect(isOnline(eventId, englishId)).toBe(true);
    await pass(10 * SECOND);
    expect(codec.loads).toBeGreaterThan(1);
    expect(codec.loads).toBeLessThan(6);
  });

  it('tries at a calm pace to go on air when media refuses', async () => {
    fakeMediaControls.failTap = true;
    await sourceOnAir();
    await pass(SECOND);
    expect(isOnline(eventId, englishId)).toBe(false);
    fakeMediaControls.failTap = false;
    await pass(2 * SECOND);
    expect(isOnline(eventId, englishId)).toBe(true);
  });

  it('leaves the source and other voices alone', async () => {
    const germanId = addVoice('german', 'de');
    const source = await sourceOnAir();
    await listen('one');
    await listen('two', germanId);
    const [english, german] = opened as [FakeSession, FakeSession];
    german.ready();
    german.speak(2);
    english.fail('refused');
    await pass();

    expect(control(englishId)).toEqual({ state: 'interrupted' });
    expect(control(germanId)).toEqual({ state: 'speaking' });
    expect(channelStatus(eventId, sourceId).producerId).toBe(source.producerId);
    expect(german.open).toBe(true);
  });
});

it('tells about each change once', async () => {
  const changes = () =>
    published.filter((fact) => fact.type === 'voice-changed' && fact.channelId === englishId);
  await sourceOnAir();
  expect(changes()).toHaveLength(1);
  notifications.publish({ type: 'channels-changed', eventId });
  await pass();
  expect(changes()).toHaveLength(1);
});
