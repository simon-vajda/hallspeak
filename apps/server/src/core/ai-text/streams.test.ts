import type { AiTextStatus, AiTextUpdate } from '@hallspeak/contract/socket';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../db/client';
import { createTestDb } from '../../db/testing';
import { createChannel, updateChannel } from '../channels.service';
import { createEvent, updateEvent } from '../events.service';
import { handover } from '../handover';
import {
  closeProducer,
  isOnline,
  pauseProducer,
  releasePeer,
  resumeProducer,
  revokeChannel,
  revokeEvent,
} from '../media';
import { failWorker, fakeMediaControls, goLive, startFakeMedia } from '../media/testing';
import { type Notification, notifications } from '../notifications';
import { presence } from '../presence';
import type { AiTextProvider, StreamFailure, TextStreamOptions } from './provider';
import { AiTextStreams, SOURCE_GRACE_MS } from './streams';

class FakeStream {
  open = true;
  finalized = 0;
  constructor(readonly options: TextStreamOptions) {}
  write = () => {};
  finalize = () => {
    this.finalized += 1;
  };
  close = () => {
    this.open = false;
  };
  say(final: string, tail = '') {
    const column = { final, tail };
    this.options.onText({ original: column, translation: column, language: 'hu' });
  }
  fail(failure: StreamFailure) {
    this.open = false;
    this.options.onFailure(failure);
  }
}

interface Speaker {
  channelId: number;
  slug: string;
  socketId: string;
  producerId: string;
}

let db: Db;
let cleanup: () => void;
let stopMedia: () => Promise<void>;
let unsubscribe: () => void;
let eventId: number;
let sourceId: number;
let englishId: number;
let germanId: number;
let key: string | null;
let opened: FakeStream[];
let openStream: (options: TextStreamOptions) => FakeStream;
let streams: AiTextStreams;
let published: Notification[];
let statuses: Map<string, AiTextStatus[]>;
let updates: Map<string, AiTextUpdate[]>;

const running = () => opened.filter((stream) => stream.open);
const latest = () => opened.at(-1) as FakeStream;
const statusOf = (socketId: string) => statuses.get(socketId)?.at(-1);
const wordsOf = (socketId: string) =>
  (updates.get(socketId) ?? []).map((update) => update.original.final);

beforeEach(async () => {
  vi.useFakeTimers();
  ({ db, cleanup } = createTestDb());
  stopMedia = await startFakeMedia();
  const event = createEvent(db, { name: 'Sunday', enabled: true });
  eventId = event.id;
  sourceId = createChannel(db, eventId, { slug: 'source', name: 'Source', enabled: true }).id;
  const aiText = { sourceChannelId: sourceId, targetLanguage: 'en' };
  englishId = createChannel(db, eventId, {
    slug: 'english',
    name: 'English',
    enabled: true,
    aiText,
  }).id;
  germanId = createChannel(db, eventId, {
    slug: 'german',
    name: 'German',
    enabled: true,
    aiText: { ...aiText, targetLanguage: 'de' },
  }).id;

  key = 'key-1';
  opened = [];
  openStream = (options) => {
    const stream = new FakeStream(options);
    opened.push(stream);
    return stream;
  };
  const provider: AiTextProvider = {
    checkKey: async () => 'accepted',
    targetLanguages: async () => [],
    openStream: (options) => openStream(options),
  };
  streams = new AiTextStreams({
    db,
    key: () => (key === null ? null : { provider: 'soniox', apiKey: key }),
    providers: { soniox: provider },
  });

  published = [];
  statuses = new Map();
  updates = new Map();
  unsubscribe = notifications.subscribe((n) => {
    published.push(n);
    if (n.type === 'ai-text-status') {
      statuses.set(n.socketId, [...(statuses.get(n.socketId) ?? []), n.status]);
    }
    if (n.type === 'ai-text-update') {
      updates.set(n.socketId, [...(updates.get(n.socketId) ?? []), n.update]);
    }
  });
});

afterEach(async () => {
  streams.close();
  expect(running()).toEqual([]);
  unsubscribe();
  await stopMedia();
  for (const channelId of [sourceId, englishId, germanId]) {
    handover.forgetChannel(channelId);
    presence.releaseChannel(channelId);
    for (const { socketId } of presence.studios(channelId)) {
      presence.release(socketId);
    }
  }
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
  cleanup();
});

async function onAir(channelId: number, slug: string, socketId = slug): Promise<Speaker> {
  const sessionId = `${socketId}-studio`;
  presence.take({ eventId, channelId, sessionId, socketId });
  const { producerId } = await goLive({ eventId, socketId, channelId, slug, sessionId });
  return { channelId, slug, socketId, producerId };
}
const sourceOnAir = () => onAir(sourceId, 'source');
const english = () => onAir(englishId, 'english');
const media = ({ socketId }: Speaker) => ({ eventId, socketId, sessionId: `${socketId}-studio` });
const mute = (speaker: Speaker) =>
  pauseProducer(media(speaker), speaker.channelId, speaker.producerId);
const unmute = (speaker: Speaker) =>
  resumeProducer(media(speaker), speaker.channelId, speaker.producerId);
const end = (speaker: Speaker) =>
  closeProducer(media(speaker), speaker.channelId, speaker.producerId);
const panel = (channelId: number, socketId: string, on = true) =>
  streams.setPanel({ eventId, channelId, socketId }, on);

async function translating() {
  const source = await sourceOnAir();
  const interpreter = await english();
  panel(englishId, 'english');
  latest().say('Jó ');
  expect(statusOf('english')).toEqual({ state: 'translating' });
  return { source, interpreter };
}

describe('when a stream exists', () => {
  it('needs the studio on air, not only open', async () => {
    await sourceOnAir();
    presence.registerStudio({
      eventId,
      channelId: englishId,
      sessionId: 'english-studio',
      socketId: 'english',
    });
    panel(englishId, 'english');
    expect(opened).toEqual([]);
    expect(statusOf('english')).toBeUndefined();

    await english();
    expect(running()).toHaveLength(1);
    expect(latest().options).toMatchObject({ apiKey: 'key-1', targetLanguage: 'en' });
    expect(statusOf('english')).toEqual({ state: 'starting' });
  });

  it('needs the panel on', async () => {
    await sourceOnAir();
    await english();
    expect(opened).toEqual([]);
  });

  it('waits for the source', async () => {
    await english();
    panel(englishId, 'english');
    expect(opened).toEqual([]);
    expect(statusOf('english')).toEqual({ state: 'waiting' });

    await sourceOnAir();
    expect(running()).toHaveLength(1);
  });

  it('is shared by two channels with the same language', async () => {
    updateChannel(db, germanId, { aiText: { sourceChannelId: sourceId, targetLanguage: 'en' } });
    await sourceOnAir();
    await english();
    await onAir(germanId, 'german');
    panel(englishId, 'english');
    panel(germanId, 'german');
    expect(opened).toHaveLength(1);

    panel(englishId, 'english', false);
    latest().say('Szia ');
    expect(wordsOf('english')).toEqual([]);
    expect(wordsOf('german')).toEqual(['Szia ']);

    panel(germanId, 'german', false);
    expect(running()).toEqual([]);
  });

  it('is separate for each language', async () => {
    await sourceOnAir();
    await english();
    await onAir(germanId, 'german');
    panel(englishId, 'english');
    panel(germanId, 'german');
    expect(running().map((stream) => stream.options.targetLanguage)).toEqual(['en', 'de']);
  });

  it('closes when the interpreter ends their broadcast', async () => {
    const { interpreter } = await translating();
    await end(interpreter);
    expect(running()).toEqual([]);
  });

  it('follows the claim to the next interpreter without reopening', async () => {
    const { interpreter } = await translating();
    panel(englishId, 'colleague');
    presence.move({
      eventId,
      channelId: englishId,
      sessionId: 'colleague-studio',
      socketId: 'colleague',
    });
    latest().say('napot ');

    expect(opened).toHaveLength(1);
    expect(wordsOf(interpreter.socketId)).toEqual(['Jó ']);
    expect(wordsOf('colleague')).toEqual(['napot ']);
    expect(statusOf('colleague')).toEqual({ state: 'translating' });
  });
});

describe('an interrupted source', () => {
  it('keeps its stream through a short mute', async () => {
    const { source } = await translating();
    await mute(source);
    expect(statusOf('english')).toEqual({ state: 'source_muted' });
    expect(latest().finalized).toBe(1);

    vi.advanceTimersByTime(SOURCE_GRACE_MS - 1_000);
    await unmute(source);
    vi.advanceTimersByTime(SOURCE_GRACE_MS);
    expect(opened).toHaveLength(1);
    expect(running()).toHaveLength(1);
    expect(statusOf('english')).toEqual({ state: 'translating' });
  });

  it('returns to starting when no words had arrived', async () => {
    const source = await sourceOnAir();
    await english();
    panel(englishId, 'english');
    await mute(source);
    await unmute(source);
    expect(opened).toHaveLength(1);
    expect(statusOf('english')).toEqual({ state: 'starting' });
  });

  it('loses its stream after the grace period and gets a new one', async () => {
    const { source } = await translating();
    await mute(source);
    vi.advanceTimersByTime(SOURCE_GRACE_MS);
    expect(running()).toEqual([]);
    expect(statusOf('english')).toEqual({ state: 'source_muted' });

    await unmute(source);
    expect(opened).toHaveLength(2);
    expect(statusOf('english')).toEqual({ state: 'starting' });
  });

  it('does not open a stream while muted', async () => {
    const source = await sourceOnAir();
    await mute(source);
    await english();
    panel(englishId, 'english');
    expect(opened).toEqual([]);
    expect(statusOf('english')).toEqual({ state: 'source_muted' });
  });

  it('continues on the same stream when the speaker reconnects', async () => {
    await translating();
    releasePeer(eventId, 'source');
    expect(statusOf('english')).toEqual({ state: 'waiting' });

    vi.advanceTimersByTime(SOURCE_GRACE_MS - 1_000);
    await goLive({
      eventId,
      socketId: 'source-2',
      sessionId: 'source-studio',
      channelId: sourceId,
      slug: 'source',
    });
    expect(opened).toHaveLength(1);
    expect(statusOf('english')).toEqual({ state: 'translating' });
  });

  it('closes at once when the speaker ends the broadcast', async () => {
    const { source } = await translating();
    await end(source);
    expect(running()).toEqual([]);
    expect(statusOf('english')).toEqual({ state: 'waiting' });
  });
});

describe('a media worker that dies', () => {
  it('takes the stream with it, and a new one opens once both are on air again', async () => {
    await translating();

    failWorker();
    await vi.advanceTimersByTimeAsync(0);
    expect(running()).toEqual([]);

    await sourceOnAir();
    expect(opened).toHaveLength(1);
    await english();
    expect(running()).toHaveLength(1);
    expect(opened).toHaveLength(2);
  });
});

describe('admin changes', () => {
  it('leaves a running stream alone when the context is edited', async () => {
    updateEvent(db, eventId, { aiTextContext: 'Old names' });
    await translating();
    updateEvent(db, eventId, { aiTextContext: 'New names' });
    notifications.publish({ type: 'channels-changed', eventId });
    expect(opened).toHaveLength(1);
    expect(latest().options.context).toBe('Old names');

    panel(englishId, 'english', false);
    panel(englishId, 'english');
    expect(latest().options.context).toBe('New names');
  });

  it('closes the stream when AI text is removed', async () => {
    await translating();
    updateChannel(db, englishId, { aiText: null });
    notifications.publish({ type: 'channels-changed', eventId });
    expect(running()).toEqual([]);
  });

  it('changes streams with the language', async () => {
    await translating();
    updateChannel(db, englishId, { aiText: { sourceChannelId: sourceId, targetLanguage: 'fr' } });
    notifications.publish({ type: 'channels-changed', eventId });
    expect(running().map((stream) => stream.options.targetLanguage)).toEqual(['fr']);
  });

  it('closes the stream when the source is disabled', async () => {
    await translating();
    updateChannel(db, sourceId, { enabled: false });
    revokeChannel(eventId, sourceId, 'access_revoked');
    notifications.publish({ type: 'channels-changed', eventId });
    expect(running()).toEqual([]);
    expect(statusOf('english')).toEqual({ state: 'waiting' });
  });

  it('closes the stream when the event is disabled', async () => {
    await translating();
    revokeEvent(eventId, [sourceId, englishId, germanId], 'access_revoked');
    expect(running()).toEqual([]);
  });

  it('closes the stream when the key is removed and reopens it with the next key', async () => {
    await translating();
    key = null;
    notifications.publish({ type: 'ai-text-key-changed' });
    expect(running()).toEqual([]);
    expect(statusOf('english')).toEqual({ state: 'unavailable', reason: 'no_key' });

    key = 'key-2';
    notifications.publish({ type: 'ai-text-key-changed' });
    expect(running().map((stream) => stream.options.apiKey)).toEqual(['key-2']);
  });
});

describe('a provider failure', () => {
  it.each(['no_credit', 'key_rejected'] as const)(
    'reports %s, tries again after a minute and leaves the audio alone',
    async (reason) => {
      await translating();
      published = [];
      latest().fail(reason);
      expect(statusOf('english')).toEqual({ state: 'unavailable', reason });

      vi.advanceTimersByTime(59_000);
      expect(opened).toHaveLength(1);
      vi.advanceTimersByTime(1_000);
      expect(opened).toHaveLength(2);
      expect(published.every((n) => n.type === 'ai-text-status')).toBe(true);
      expect(isOnline(eventId, sourceId) && isOnline(eventId, englishId)).toBe(true);
    },
  );

  it('tries a new key at once', async () => {
    await translating();
    latest().fail('key_rejected');
    key = 'key-2';
    notifications.publish({ type: 'ai-text-key-changed' });
    expect(running().map((stream) => stream.options.apiKey)).toEqual(['key-2']);
    vi.advanceTimersByTime(120_000);
    expect(opened).toHaveLength(2);
  });

  it('retries a temporary one with growing delays until words arrive', async () => {
    await translating();
    const failAndExpectRetryAfter = (delayMs: number) => {
      const before = opened.length;
      latest().fail('temporary');
      expect(statusOf('english')).toEqual({ state: 'unavailable', reason: 'not_answering' });
      vi.advanceTimersByTime(delayMs - 1);
      expect(opened).toHaveLength(before);
      vi.advanceTimersByTime(1);
      expect(opened).toHaveLength(before + 1);
    };
    for (const delayMs of [1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000]) {
      failAndExpectRetryAfter(delayMs);
    }
    latest().say('Újra ');
    failAndExpectRetryAfter(1_000);
  });

  it('replaces a stream at its time limit without calling text unavailable', async () => {
    await translating();
    latest().fail('session_limit');
    expect(running()).toHaveLength(1);
    latest().say('napot ');
    expect(statuses.get('english')?.map((status) => status.state)).not.toContain('unavailable');

    const numbers = updates.get('english')?.map((update) => update.stream) ?? [];
    expect(new Set(numbers).size).toBe(2);
  });

  it('does not reopen in a loop when the limit comes before any words', async () => {
    await sourceOnAir();
    await english();
    panel(englishId, 'english');
    latest().fail('session_limit');
    expect(opened).toHaveLength(1);
    vi.advanceTimersByTime(1_000);
    expect(opened).toHaveLength(2);
  });

  it('does not retry for a source that has gone quiet', async () => {
    const { source } = await translating();
    latest().fail('temporary');
    await mute(source);
    vi.advanceTimersByTime(60_000);
    expect(opened).toHaveLength(1);

    await unmute(source);
    expect(opened).toHaveLength(2);
  });

  it('stops retrying when nobody is reading', async () => {
    await translating();
    latest().fail('temporary');
    panel(englishId, 'english', false);
    vi.advanceTimersByTime(60_000);
    expect(opened).toHaveLength(1);
  });

  it('ignores a report from a stream it has replaced', async () => {
    await translating();
    const old = latest();
    panel(englishId, 'english', false);
    panel(englishId, 'english');
    old.fail('temporary');
    expect(running()).toHaveLength(1);
    expect(statusOf('english')).toEqual({ state: 'starting' });
  });

  it('keeps other streams and the audio when opening one throws', async () => {
    const open = openStream;
    openStream = (options) => {
      if (options.targetLanguage === 'de') {
        throw new Error('no socket');
      }
      return open(options);
    };
    await translating();
    await onAir(germanId, 'german');
    panel(germanId, 'german');
    expect(statusOf('german')).toEqual({ state: 'unavailable', reason: 'not_answering' });
    expect(running()).toHaveLength(1);
    latest().say('napot ');
    expect(wordsOf('english')).toEqual(['Jó ', 'napot ']);
  });

  it('does not keep a stream that failed while it was being opened', async () => {
    const open = openStream;
    openStream = (options) => {
      const stream = open(options);
      options.onFailure('temporary');
      return stream;
    };
    await sourceOnAir();
    await english();
    panel(englishId, 'english');
    expect(running()).toEqual([]);
    expect(statusOf('english')).toEqual({ state: 'unavailable', reason: 'not_answering' });
  });

  it('counts audio it cannot read as a failure', async () => {
    fakeMediaControls.failTap = true;
    await sourceOnAir();
    await english();
    panel(englishId, 'english');
    await vi.advanceTimersByTimeAsync(0);
    expect(running()).toEqual([]);
    expect(statusOf('english')).toEqual({ state: 'unavailable', reason: 'not_answering' });
  });
});
