import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AiTextUpdate, ChannelStatus, VoiceState } from '@hallspeak/contract/socket';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SocketAuth } from '../../core/access';
import { authorizeHandshake } from '../../core/access';
import { saveAiVoiceKey, startAiSettings } from '../../core/ai-settings';
import { startAiVoices, stopAiVoices } from '../../core/ai-voice';
import type { VoiceSessionOptions } from '../../core/ai-voice/provider';
import * as channelsService from '../../core/channels.service';
import { type createChannel, updateChannel } from '../../core/channels.service';
import { createEvent } from '../../core/events.service';
import { listenerHistory } from '../../core/listener-history';
import { createTransport, evictStudios, isOnline, listenerCount } from '../../core/media';
import { goLive, startFakeMedia } from '../../core/media/testing';
import { notifications } from '../../core/notifications';
import { presence } from '../../core/presence';
import { reports } from '../../core/reports';
import type { Db } from '../../db/client';
import { createTestDb } from '../../db/testing';
import { SERVER_VERSION } from '../../version';
import { channelRoom, eventRoom } from '../lib/rooms';
import { showAiTextPanel } from './ai-text.handlers';
import { joinChannel } from './channels.handlers';
import {
  cancelHandover,
  confirmHandover,
  requestHandover,
  takeOverHandover,
} from './handover.handlers';
import {
  applyNotification,
  type LifecycleServer,
  releaseSocket,
  seedAudience,
} from './lifecycle.handlers';
import {
  getCapabilities,
  openTransport,
  resumeConsuming,
  startConsuming,
  startProducing,
} from './media.handlers';
import { submitReport } from './reports.handlers';
import { muteVoice, sendVoiceState } from './voice.handlers';

const sessions = vi.hoisted(() => [] as unknown[]);
vi.mock('../../core/ai-voice/registry', () => ({
  aiVoiceProviders: {
    gemini: {
      checkKey: async () => 'accepted',
      languages: ['de'],
      presetVoices: async () => [],
      openSession: (options: unknown) => {
        sessions.push(options);
        return { write: () => {}, close: () => {} };
      },
    },
  },
}));

interface Page {
  id: string;
  auth: SocketAuth;
  rooms: Set<string>;
  received: { event: string; payload: unknown }[];
  connected: boolean;
}

let db: Db;
let cleanup: () => void;
let stopMedia: () => Promise<void>;
let unsubscribe: () => void;
let dataDir: string;
let pin: string;
let eventId: number;
let source: ReturnType<typeof createChannel>;
let german: ReturnType<typeof createChannel>;
let pages: Page[];
let io: LifecycleServer;

const settle = () => vi.advanceTimersByTimeAsync(0);
const provider = () => sessions.at(-1) as VoiceSessionOptions;

function connect(id: string, speakerCode?: string): Page {
  const result = authorizeHandshake(
    db,
    presence,
    {
      clientType: 'web',
      clientVersion: SERVER_VERSION,
      pin,
      ...(speakerCode === undefined ? {} : { speakerCode, studioSession: `${id}-session` }),
    },
    id,
  );
  if (!result.ok) {
    throw new Error(result.error);
  }
  const auth = result.data;
  const rooms = new Set([id, eventRoom(eventId)]);
  const own = auth.controlChannelId ?? auth.speakerChannelId;
  if (own !== null) {
    rooms.add(channelRoom(own));
  }
  const page: Page = { id, auth, rooms, received: [], connected: true };
  pages.push(page);
  return page;
}
const control = (id: string) => {
  const page = connect(id, german.speakerCode);
  sendVoiceState(db, io.to(id), german.id);
  seedAudience(db, io, eventId, german.id, id);
  return page;
};
const socketOf = (page: Page) => ({
  id: page.id,
  rooms: page.rooms,
  join: (room: string) => void page.rooms.add(room),
  leave: (room: string) => void page.rooms.delete(room),
});
function received<T>(page: Page, event: string): T[] {
  return page.received.filter((sent) => sent.event === event).map((sent) => sent.payload as T);
}
const stateOf = (page: Page) => received<VoiceState>(page, 'voice:state').at(-1);

async function sourceOnAir() {
  await goLive({ eventId, socketId: 'speaker', channelId: source.id, slug: 'source' });
  await settle();
}
async function listen(page: Page) {
  await createTransport({ eventId, socketId: page.id }, 'recv', { create: false });
  const { consumerId } = await startConsuming(db, page, page.auth, {
    slug: 'german',
    rtpCapabilities: {},
  });
  await resumeConsuming(page, page.auth, { consumerId });
  await settle();
}

beforeEach(async () => {
  vi.useFakeTimers();
  sessions.length = 0;
  pages = [];
  dataDir = mkdtempSync(join(tmpdir(), 'hallspeak-voice-'));
  startAiSettings(join(dataDir, 'ai.json'));
  saveAiVoiceKey({ provider: 'gemini', apiKey: 'key-1' });
  ({ db, cleanup } = createTestDb());
  stopMedia = await startFakeMedia();
  ({ id: eventId, pin } = createEvent(db, { name: 'Sunday', enabled: true }));
  source = channelsService.createChannel(db, eventId, {
    slug: 'source',
    name: 'Hungarian',
    enabled: true,
  });
  german = channelsService.createChannel(db, eventId, {
    slug: 'german',
    name: 'German',
    enabled: true,
    kind: 'ai_voice',
    aiVoice: { sourceChannelId: source.id, targetLanguage: 'de', voice: 'Kore' },
  });

  const deliver = (room: string, except: string[]) => ({
    emit: (event: string, payload: unknown) => {
      for (const page of pages) {
        if (page.connected && page.rooms.has(room) && !except.some((r) => page.rooms.has(r))) {
          page.received.push({ event, payload });
        }
      }
    },
  });
  io = {
    to: (room: string) => deliver(room, []),
    except: (excluded: string[]) => ({ to: (room: string) => deliver(room, excluded) }),
    in: () => ({ disconnectSockets: () => undefined }),
    sockets: {
      sockets: {
        get: (id: string) => ({
          disconnect: () => {
            const page = pages.find((candidate) => candidate.id === id);
            if (page) {
              page.connected = false;
              releaseSocket(page, page.auth);
            }
          },
        }),
      },
    },
  } as unknown as LifecycleServer;
  startAiVoices(db);
  unsubscribe = notifications.subscribe((fact) => applyNotification(io, db, fact));
  await settle();
});

afterEach(async () => {
  for (const page of pages) {
    presence.release(page.id);
  }
  presence.releaseChannel(source.id);
  stopAiVoices();
  unsubscribe();
  await stopMedia();
  listenerHistory.close();
  reports.close();
  vi.useRealTimers();
  cleanup();
  rmSync(dataDir, { recursive: true });
});

describe('a control page', () => {
  it('is told about the voice as it connects, and nothing about a handover', async () => {
    const page = control('one');
    expect(stateOf(page)).toEqual({
      source: { name: 'Hungarian', state: 'off' },
      targetLanguage: 'de',
      condition: { state: 'off_air' },
      muted: false,
      onAirMs: null,
    });

    await vi.advanceTimersByTimeAsync(1_000);
    await sourceOnAir();
    expect(stateOf(page)).toMatchObject({
      source: { state: 'live' },
      condition: { state: 'ready' },
      onAirMs: 0,
    });
    expect(received(page, 'handover:state')).toEqual([]);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(stateOf(control('two'))?.onAirMs).toBe(5_000);
  });

  it('shares the mute with every other page of the channel', async () => {
    const one = control('one');
    const two = control('two');
    await sourceOnAir();

    muteVoice(one.auth, { muted: true });
    await settle();
    for (const page of [one, two]) {
      expect(stateOf(page)).toMatchObject({ muted: true, condition: { state: 'voice_muted' } });
    }
    muteVoice(two.auth, { muted: false });
    await settle();
    expect(stateOf(one)).toMatchObject({ muted: false, condition: { state: 'ready' } });
  });

  it('gets the audience and the reports, which no guest does', async () => {
    const one = control('one');
    const two = control('two');
    const guest = connect('guest');
    joinChannel(db, socketOf(guest), guest.auth, 'german');
    await sourceOnAir();
    await listen(guest);
    submitReport(db, guest, guest.auth, { slug: 'german', category: 'quiet' });
    await vi.advanceTimersByTimeAsync(1_000);

    for (const page of [one, two]) {
      expect(received(page, 'channel:listeners').at(-1)).toEqual({ slug: 'german', count: 1 });
      expect(received(page, 'channel:reports').at(-1)).toMatchObject({
        rows: [{ category: 'quiet', count: 1 }],
      });
      expect(received(page, 'channel:listener-history')).toHaveLength(1);
    }
    for (const event of ['channel:listeners', 'channel:reports', 'channel:listener-history']) {
      expect(received(guest, event)).toEqual([]);
    }
  });

  it('gets the words, which no guest does', async () => {
    const page = control('one');
    const guest = connect('guest');
    joinChannel(db, socketOf(guest), guest.auth, 'german');
    await sourceOnAir();
    await listen(guest);
    provider().onWords({
      original: { final: 'Jó ', tail: '' },
      translation: { final: 'Guten ', tail: '' },
      language: 'hu',
    });

    expect(received<AiTextUpdate>(page, 'voice:text')).toMatchObject([
      { translation: { final: 'Guten ' } },
    ]);
    expect(received(guest, 'voice:text')).toEqual([]);
    expect(received(guest, 'voice:state')).toEqual([]);
  });

  it('starts the voice by listening in, without being counted', async () => {
    const page = control('one');
    await sourceOnAir();
    await listen(page);
    expect(sessions).toHaveLength(1);
    expect(listenerCount(eventId, german.id)).toBe(0);
  });

  it('hears about a renamed source and another language', async () => {
    const page = control('one');
    updateChannel(db, source.id, { name: 'Magyar' });
    updateChannel(db, german.id, {
      aiVoice: { sourceChannelId: source.id, targetLanguage: 'pl', voice: 'Kore' },
    });
    notifications.publish({ type: 'channels-changed', eventId });
    expect(stateOf(page)).toMatchObject({ source: { name: 'Magyar' }, targetLanguage: 'pl' });
  });

  it('may neither speak nor hand over, nor open a room for an event that is off air', async () => {
    const page = control('one');
    const refused = expect.objectContaining({ code: 'not_speaker' });
    await expect(getCapabilities(page, page.auth)).rejects.toMatchObject({ code: 'not_live' });
    await sourceOnAir();
    await expect(openTransport(page, page.auth, { direction: 'send' })).rejects.toEqual(refused);
    await expect(
      startProducing(db, page, page.auth, { slug: 'german', rtpParameters: {}, paused: false }),
    ).rejects.toEqual(refused);
    for (const verb of [requestHandover, cancelHandover, confirmHandover, takeOverHandover]) {
      expect(() => verb(page, page.auth)).toThrow(refused);
    }
    expect(() => showAiTextPanel(page, page.auth, { on: true })).toThrow(refused);
  });

  it('is cut off by a new code while guests go on listening', async () => {
    const one = control('one');
    const two = control('two');
    const guest = connect('guest');
    await sourceOnAir();
    await listen(guest);

    evictStudios(eventId, german.id, 'access_revoked');
    await settle();
    expect([one.connected, two.connected, guest.connected]).toEqual([false, false, true]);
    expect(isOnline(eventId, german.id)).toBe(true);
    expect(listenerCount(eventId, german.id)).toBe(1);
  });
});

describe('everybody else', () => {
  it('cannot mute the voice', () => {
    const refused = expect.objectContaining({ code: 'not_operator' });
    const guest = connect('guest');
    const studio = connect('studio', source.speakerCode);
    for (const { auth } of [guest, studio]) {
      expect(() => muteVoice(auth, { muted: true })).toThrow(refused);
    }
  });

  it('learns that the voice is starting or interrupted, never why or that nobody listens', async () => {
    const guest = connect('guest');
    const joined = joinChannel(db, socketOf(guest), guest.auth, 'german');
    expect(joined).toMatchObject({ online: false, voice: null });
    await sourceOnAir();
    await listen(guest);
    provider().onFailure('no_credit');
    await settle();

    const voices = received<ChannelStatus>(guest, 'channel:status')
      .filter((status) => status.slug === 'german')
      .map((status) => status.voice);
    expect(voices).toEqual([null, 'starting', 'interrupted']);
    expect(JSON.stringify(guest.received)).not.toMatch(/credit|ready|admin/);
  });

  it('gets the status of an interpreted channel exactly as before', async () => {
    const guest = connect('guest');
    await sourceOnAir();
    const status = received<ChannelStatus>(guest, 'channel:status').find(
      ({ slug }) => slug === 'source',
    );
    expect(status).toEqual({
      slug: 'source',
      online: true,
      muted: false,
      producerId: expect.any(String),
      incomingProducerId: null,
    });
  });
});

it('keeps a hidden voice to its own control pages', async () => {
  updateChannel(db, german.id, { hidden: true });
  const page = control('one');
  const guest = connect('guest');
  expect(() => joinChannel(db, socketOf(guest), guest.auth, 'german')).toThrow('No channel');
  await sourceOnAir();
  await listen(page);

  expect(stateOf(page)?.condition).toEqual({ state: 'starting' });
  expect(
    received<ChannelStatus>(guest, 'channel:status').filter(({ slug }) => slug === 'german'),
  ).toEqual([]);
});
