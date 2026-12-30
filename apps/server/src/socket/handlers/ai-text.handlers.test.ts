import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SocketAuth } from '../../core/access';
import { saveAiTextKey, startAiSettings } from '../../core/ai-settings';
import { startAiText, stopAiText } from '../../core/ai-text';
import type { TextStreamOptions } from '../../core/ai-text/provider';
import { createChannel, updateChannel } from '../../core/channels.service';
import { createEvent } from '../../core/events.service';
import { handover } from '../../core/handover';
import { revokeChannel } from '../../core/media';
import { goLive, startFakeMedia } from '../../core/media/testing';
import { notifications } from '../../core/notifications';
import { presence } from '../../core/presence';
import type { Db } from '../../db/client';
import { createTestDb } from '../../db/testing';
import { sendStudioSettings, showAiTextPanel } from './ai-text.handlers';
import { applyNotification, type LifecycleServer, releaseSocket } from './lifecycle.handlers';

const { streams } = vi.hoisted(() => ({ streams: [] as TextStreamOptions[] }));

vi.mock('../../core/ai-text/registry', () => ({
  aiTextProviders: {
    soniox: {
      openStream: (options: TextStreamOptions) => {
        streams.push(options);
        return { write: () => {}, finalize: () => {}, close: () => {} };
      },
    },
  },
}));

const STUDIO = 'studio-english';
const COLLEAGUE = 'studio-colleague';

let db: Db;
let cleanup: () => void;
let stopMedia: () => Promise<void>;
let unsubscribe: () => void;
let folder: string;
let eventId: number;
let sourceId: number;
let englishId: number;
let listener: SocketAuth;
let interpreter: SocketAuth;
/** Every message by the room it was addressed to. */
let sent: Array<{ room: string; event: string; payload: unknown }>;

const emitter = (room: string) => ({
  emit: (event: string, payload: unknown) => void sent.push({ room, event, payload }),
});
const aiTextRooms = () => [
  ...new Set(sent.filter(({ event }) => event.startsWith('ai-text:')).map(({ room }) => room)),
];
const settingsSentTo = (room: string) =>
  sent.filter((m) => m.room === room && m.event === 'studio:settings').map((m) => m.payload);

beforeEach(async () => {
  ({ db, cleanup } = createTestDb());
  stopMedia = await startFakeMedia();
  folder = mkdtempSync(join(tmpdir(), 'hallspeak-ai-text-'));
  startAiSettings(join(folder, 'ai.json'));
  saveAiTextKey({ provider: 'soniox', apiKey: 'key' });
  startAiText(db);
  streams.length = 0;
  sent = [];

  const io = {
    to: emitter,
    except: () => ({ to: emitter }),
    in: () => ({ disconnectSockets: () => undefined }),
    sockets: {
      sockets: {
        get: (id: string) => ({ disconnect: () => releaseSocket({ id }, interpreter) }),
      },
    },
  } as unknown as LifecycleServer;
  unsubscribe = notifications.subscribe((n) => applyNotification(io, db, n));

  const event = createEvent(db, { name: 'Sunday', enabled: true });
  eventId = event.id;
  sourceId = createChannel(db, eventId, { slug: 'original', name: 'Original', enabled: true }).id;
  englishId = createChannel(db, eventId, {
    slug: 'english',
    name: 'English',
    enabled: true,
    aiText: { sourceChannelId: sourceId, targetLanguage: 'en' },
  }).id;
  listener = {
    eventId,
    pin: event.pin,
    speakerChannelId: null,
    controlChannelId: null,
    studioSession: null,
  };
  interpreter = {
    ...listener,
    speakerChannelId: englishId,
    controlChannelId: null,
    studioSession: STUDIO,
  };

  for (const id of [STUDIO, COLLEAGUE]) {
    presence.registerStudio({ eventId, channelId: englishId, sessionId: id, socketId: id });
  }
});

afterEach(async () => {
  stopAiText();
  unsubscribe();
  await stopMedia();
  for (const channelId of [sourceId, englishId]) {
    handover.forgetChannel(channelId);
    presence.releaseChannel(channelId);
  }
  for (const id of [STUDIO, COLLEAGUE, 'source']) {
    presence.release(id);
  }
  rmSync(folder, { recursive: true });
  cleanup();
});

async function translating() {
  await goLive({ eventId, socketId: 'source', channelId: sourceId, slug: 'original' });
  await goLive({
    eventId,
    socketId: STUDIO,
    sessionId: STUDIO,
    channelId: englishId,
    slug: 'english',
  });
  showAiTextPanel({ id: STUDIO }, interpreter, { on: true });
  showAiTextPanel({ id: COLLEAGUE }, { ...interpreter, studioSession: COLLEAGUE }, { on: true });
}

const say = (text: string) => {
  const column = { final: text, tail: '' };
  streams.at(-1)?.onText({ original: column, translation: column, language: 'hu' });
};

describe('AI text over the socket', () => {
  it('reaches the studio on air and nobody else', async () => {
    await translating();
    say('Kedves testvérek');
    expect(aiTextRooms()).toEqual([STUDIO]);
    expect(sent).toContainEqual({
      room: STUDIO,
      event: 'ai-text:text',
      payload: expect.objectContaining({ language: 'hu' }),
    });
  });

  it('is refused to a guest', () => {
    expect(() => showAiTextPanel({ id: 'guest' }, listener, { on: true })).toThrow(
      expect.objectContaining({ code: 'not_speaker' }),
    );
  });

  it('stops when the studio disconnects', async () => {
    await translating();
    say('before');
    expect(aiTextRooms()).toEqual([STUDIO]);
    releaseSocket({ id: STUDIO }, interpreter);
    sent = [];
    say('after');
    expect(aiTextRooms()).toEqual([]);
  });

  it('stops when the speaker code is regenerated', async () => {
    await translating();
    say('before');
    expect(aiTextRooms()).toEqual([STUDIO]);
    revokeChannel(eventId, englishId, 'access_revoked');
    sent = [];
    say('after');
    expect(aiTextRooms()).toEqual([]);
  });
});

describe('studio settings', () => {
  it('name the source and the language, without identifiers', () => {
    sendStudioSettings(db, emitter(STUDIO), englishId);
    expect(settingsSentTo(STUDIO)).toEqual([
      { hidden: false, aiText: { sourceName: 'Original', targetLanguage: 'en' } },
    ]);
  });

  it('go to every studio of the event again when an admin changes a channel', () => {
    updateChannel(db, sourceId, { name: 'Hungarian', hidden: true });
    presence.registerStudio({
      eventId,
      channelId: sourceId,
      sessionId: 'source',
      socketId: 'source',
    });
    notifications.publish({ type: 'channels-changed', eventId });

    const settings = { hidden: false, aiText: { sourceName: 'Hungarian', targetLanguage: 'en' } };
    expect(settingsSentTo(STUDIO)).toEqual([settings]);
    expect(settingsSentTo(COLLEAGUE)).toEqual([settings]);
    expect(settingsSentTo('source')).toEqual([{ hidden: true, aiText: null }]);
    expect(sent.every(({ room }) => [STUDIO, COLLEAGUE, 'source'].includes(room))).toBe(true);
  });
});
