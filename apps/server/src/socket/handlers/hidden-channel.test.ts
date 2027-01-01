import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SocketAuth } from '../../core/access';
import { createChannel, updateChannel } from '../../core/channels.service';
import { createEvent } from '../../core/events.service';
import { handover } from '../../core/handover';
import {
  createTransport,
  isOnline,
  listenerCount,
  resumeConsumer,
  revokeChannel,
  setChannelHidden,
} from '../../core/media';
import { goLive, startFakeMedia } from '../../core/media/testing';
import { notifications } from '../../core/notifications';
import { presence } from '../../core/presence';
import { reports } from '../../core/reports';
import type { Db } from '../../db/client';
import { createTestDb } from '../../db/testing';
import { channelRoom, eventRoom } from '../lib/rooms';
import { joinChannel, leaveChannel } from './channels.handlers';
import { applyNotification, type LifecycleServer } from './lifecycle.handlers';
import {
  pauseProducing,
  resumeProducing,
  startConsuming,
  startProducing,
  stopProducing,
} from './media.handlers';
import { submitReport } from './reports.handlers';

/** Delivers the way Socket.IO does, so a test reads what each socket actually receives. */
function fakeServer() {
  const received = new Map<string, Array<{ event: string; payload: unknown }>>();
  const rooms = new Map<string, Set<string>>();

  const connect = (id: string) => {
    received.set(id, []);
    rooms.set(id, new Set([id]));
    return {
      id,
      get rooms() {
        return rooms.get(id) ?? new Set<string>();
      },
      join: (room: string) => void rooms.get(id)?.add(room),
      leave: (room: string) => void rooms.get(id)?.delete(room),
    };
  };
  const deliver = (room: string, except: string[]) => ({
    emit: (event: string, payload: unknown) => {
      for (const [id, joined] of rooms) {
        if (joined.has(room) && !except.some((excluded) => joined.has(excluded))) {
          received.get(id)?.push({ event, payload });
        }
      }
    },
  });
  const io = {
    to: (room: string) => deliver(room, []),
    except: (excluded: string[]) => ({ to: (room: string) => deliver(room, excluded) }),
    in: () => ({ disconnectSockets: () => undefined }),
    sockets: { sockets: new Map() },
  } as unknown as LifecycleServer;

  const statuses = (id: string) =>
    (received.get(id) ?? []).filter((e) => e.event === 'channel:status').map((e) => e.payload);
  return { io, connect, received, statuses };
}

const SLUG = 'original';
const SPEAKER = 'speaker-a';
const STUDIO = 'studio-original';
const NOT_FOUND = expect.objectContaining({ code: 'not_found' });

let db: Db;
let cleanup: () => void;
let stopMedia: () => Promise<void>;
let unsubscribe: () => void;
let server: ReturnType<typeof fakeServer>;
let eventId: number;
let channelId: number;
let listener: SocketAuth;
let speaker: SocketAuth;
let otherSpeaker: SocketAuth;

beforeEach(async () => {
  ({ db, cleanup } = createTestDb());
  stopMedia = await startFakeMedia();
  server = fakeServer();
  unsubscribe = notifications.subscribe((n) => applyNotification(server.io, db, n));

  const event = createEvent(db, { name: 'Sunday', enabled: true });
  eventId = event.id;
  channelId = createChannel(db, eventId, { slug: SLUG, name: 'Original', enabled: true }).id;
  const english = createChannel(db, eventId, { slug: 'english', name: 'English', enabled: true });
  listener = {
    eventId,
    pin: event.pin,
    speakerChannelId: null,
    controlChannelId: null,
    studioSession: null,
  };
  speaker = {
    ...listener,
    speakerChannelId: channelId,
    controlChannelId: null,
    studioSession: STUDIO,
  };
  otherSpeaker = {
    ...listener,
    speakerChannelId: english.id,
    controlChannelId: null,
    studioSession: 'studio-english',
  };
});

afterEach(async () => {
  unsubscribe();
  await stopMedia();
  handover.forgetChannel(channelId);
  presence.releaseChannel(channelId);
  presence.release(SPEAKER);
  presence.release('speaker-b');
  reports.forgetEvent(eventId);
  cleanup();
});

function connectGuest(id: string) {
  const socket = server.connect(id);
  socket.join(eventRoom(eventId));
  return socket;
}

function connectStudio(id = SPEAKER, sessionId = STUDIO) {
  const socket = server.connect(id);
  socket.join(eventRoom(eventId));
  socket.join(channelRoom(channelId));
  presence.registerStudio({ eventId, channelId, sessionId, socketId: id });
  return socket;
}

const live = (socketId = SPEAKER, sessionId = STUDIO) =>
  goLive({ eventId, socketId, channelId, slug: SLUG, sessionId });

/** What the admin route does with a visibility change. */
function setHidden(hidden: boolean) {
  updateChannel(db, channelId, { hidden });
  setChannelHidden({ eventId, channelId, slug: SLUG }, hidden);
}

async function listen(socket: ReturnType<typeof connectGuest>) {
  joinChannel(db, socket, listener, SLUG);
  await createTransport({ eventId, socketId: socket.id }, 'recv', { create: false });
  const { consumerId } = await startConsuming(db, socket, listener, {
    slug: SLUG,
    rtpCapabilities: {},
  });
  await resumeConsumer({ eventId, socketId: socket.id }, consumerId);
}

describe('a hidden channel', () => {
  it('goes on air, mutes and ends without a word to a guest', async () => {
    connectGuest('guest');
    const studio = connectStudio();
    setHidden(true);

    const { producerId } = await live();
    await pauseProducing(studio, speaker, { producerId });
    await resumeProducing(studio, speaker, { producerId });
    await stopProducing(studio, speaker, { producerId });

    expect(server.received.get('guest')).toEqual([]);
    expect(server.statuses(SPEAKER)).toMatchObject([
      { online: true, muted: false },
      { online: true, muted: true },
      { online: true, muted: false },
      { online: false },
    ]);
  });

  it('hands over without a word to a guest', async () => {
    connectGuest('guest');
    connectStudio();
    connectStudio('speaker-b', 'studio-b');
    setHidden(true);
    const colleague = { eventId, channelId, sessionId: 'studio-b', socketId: 'speaker-b' };

    const { producerId } = await live();
    handover.request(colleague);
    handover.confirm({ eventId, channelId, sessionId: STUDIO, socketId: SPEAKER }, producerId);
    await live('speaker-b', 'studio-b');

    expect(presence.holder(channelId)).toBe('speaker-b');
    expect(server.received.get('guest')).toEqual([]);
  });

  it('answers like an unknown slug to guests and to studios of other channels', async () => {
    connectStudio();
    await live();
    setHidden(true);

    for (const auth of [listener, otherSpeaker]) {
      const socket = server.connect('outsider');
      socket.join(channelRoom(channelId));
      expect(() => joinChannel(db, socket, auth, SLUG)).toThrow(NOT_FOUND);
      expect(() => submitReport(db, socket, auth, { slug: SLUG, category: 'quiet' })).toThrow(
        NOT_FOUND,
      );
      await expect(
        startConsuming(db, socket, auth, { slug: SLUG, rtpCapabilities: {} }),
      ).rejects.toEqual(NOT_FOUND);
      await expect(
        startProducing(db, socket, auth, { slug: SLUG, rtpParameters: {}, paused: false }),
      ).rejects.toEqual(NOT_FOUND);
    }
  });

  it('still resolves for its own studio', async () => {
    const studio = connectStudio();
    setHidden(true);
    await live();

    expect(joinChannel(db, studio, speaker, SLUG)).toMatchObject({ online: true });
  });
});

describe('hiding a channel on air', () => {
  it('stops its guests and leaves its broadcaster on air', async () => {
    const guests = [connectGuest('guest-a'), connectGuest('guest-b')];
    connectStudio();
    await live();
    for (const guest of guests) {
      await listen(guest);
    }
    expect(listenerCount(eventId, channelId)).toBe(2);
    const studioBefore = server.statuses(SPEAKER).length;

    setHidden(true);

    expect(listenerCount(eventId, channelId)).toBe(0);
    expect(isOnline(eventId, channelId)).toBe(true);
    for (const guest of guests) {
      expect(server.statuses(guest.id).at(-1)).toEqual({
        slug: SLUG,
        online: false,
        muted: false,
        producerId: null,
        incomingProducerId: null,
        reason: 'ended',
      });
    }
    expect(server.statuses(SPEAKER)).toHaveLength(studioBefore);
  });

  it('refuses a consume that was already on its way', async () => {
    const guest = connectGuest('guest');
    connectStudio();
    await live();
    joinChannel(db, guest, listener, SLUG);
    await createTransport({ eventId, socketId: guest.id }, 'recv', { create: false });

    const consuming = startConsuming(db, guest, listener, { slug: SLUG, rtpCapabilities: {} });
    setHidden(true);

    await expect(consuming).rejects.toEqual(NOT_FOUND);
  });

  it('sends nothing when nobody was broadcasting', () => {
    connectGuest('guest');

    setHidden(true);

    expect(server.received.get('guest')).toEqual([]);
  });

  it('comes back for guests when it is made visible again', async () => {
    const guest = connectGuest('guest');
    const studio = connectStudio();
    const { producerId } = await live();
    await listen(guest);
    setHidden(true);

    setHidden(false);
    expect(server.statuses(guest.id).at(-1)).toMatchObject({ slug: SLUG, online: true });

    await pauseProducing(studio, speaker, { producerId });
    expect(server.statuses(guest.id).at(-1)).toMatchObject({ online: true, muted: true });
    expect(submitReport(db, guest, listener, { slug: SLUG, category: 'quiet' })).toEqual({});
  });

  it('lets a guest who was on the page leave its room', () => {
    const guest = connectGuest('guest');
    joinChannel(db, guest, listener, SLUG);
    setHidden(true);

    leaveChannel(db, guest, listener, SLUG);

    expect(guest.rooms.has(channelRoom(channelId))).toBe(false);
  });

  it('is revoked without a word to a guest', async () => {
    connectGuest('guest');
    connectStudio();
    setHidden(true);
    await live();

    revokeChannel(eventId, channelId, 'access_revoked');

    expect(isOnline(eventId, channelId)).toBe(false);
    expect(server.received.get('guest')).toEqual([]);
  });
});
