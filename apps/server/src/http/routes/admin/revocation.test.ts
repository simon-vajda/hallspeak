import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createChannel, getChannelById } from '../../../core/channels.service';
import { createEvent } from '../../../core/events.service';
import { isOnline } from '../../../core/media';
import { goLive, startFakeMedia } from '../../../core/media/testing';
import type { Notification } from '../../../core/notifications';
import { notifications } from '../../../core/notifications';
import { presence } from '../../../core/presence';
import type { Db } from '../../../db/client';
import { type ApiRequest, createTestApi } from '../../../testing/api';

let db: Db;
let cleanup: () => void;
// Every /admin route is behind requireAdmin; drop this and the whole file 401s.
let request: ApiRequest;
let stopMedia: () => Promise<void>;
let published: Notification[];
let unsubscribe: () => void;

let eventId: number;
let english: { id: number; speakerCode: string };
let spanish: { id: number };

// The test API opens the `db` singleton, so it is per-file: cleaning it up per test
// would close that connection for every test after the first.
beforeAll(async () => {
  const created = await createTestApi();
  ({ db, cleanup } = created);
  request = await created.signInAsAdmin();
});

afterAll(() => {
  cleanup();
});

beforeEach(async () => {
  stopMedia = await startFakeMedia();

  const event = createEvent(db, { name: 'Sunday', enabled: true });
  eventId = event.id;
  english = createChannel(db, event.id, { slug: 'english', name: 'English', enabled: true });
  spanish = createChannel(db, event.id, { slug: 'spanish', name: 'Spanish', enabled: true });

  published = [];
  // Every write announces itself so that studios can reread their settings; what these
  // tests are about is who loses access.
  unsubscribe = notifications.subscribe((n) => {
    if (n.type !== 'channels-changed') {
      published.push(n);
    }
  });
});

afterEach(async () => {
  unsubscribe();
  await stopMedia();
  presence.releaseChannel(english.id);
  presence.releaseChannel(spanish.id);
  vi.restoreAllMocks();
});

const patch = (path: string, body: unknown) =>
  request(path, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

async function broadcast(channelId: number, slug: string, socketId: string) {
  presence.take({ eventId, channelId, sessionId: `${socketId}-studio`, socketId });
  await goLive({ eventId, socketId, channelId, slug });
}

const evictedSockets = () =>
  published.filter((n) => n.type === 'peer-evicted').map((n) => n.socketId);
const roomEvictions = () => published.filter((n) => n.type === 'room-evicted');

describe('regenerating a speaker code', () => {
  it('closes the producer, releases the claim and evicts that speaker', async () => {
    await broadcast(english.id, 'english', 'speaker-a');

    const res = await request(`/admin/channels/${english.id}/regenerate-speaker-code`, {
      method: 'POST',
    });

    expect(res.status).toBe(200);
    expect(isOnline(eventId, english.id)).toBe(false);
    expect(presence.holder(english.id)).toBeUndefined();
    expect(evictedSockets()).toEqual(['speaker-a']);
  });

  /**
   * Every studio on the channel holds the code that was just regenerated, not only the one
   * that was live: a colleague left sitting in pre-flight could otherwise still go live.
   */
  it('evicts a studio in pre-flight as well as the one on air', async () => {
    await broadcast(english.id, 'english', 'speaker-a');
    presence.registerStudio({
      eventId,
      channelId: english.id,
      sessionId: 'studio-b',
      socketId: 'speaker-b',
    });

    await request(`/admin/channels/${english.id}/regenerate-speaker-code`, { method: 'POST' });

    expect(evictedSockets().sort()).toEqual(['speaker-a', 'speaker-b']);
    presence.release('speaker-b');
  });

  it('leaves the other channels of the event broadcasting', async () => {
    await broadcast(english.id, 'english', 'speaker-a');
    await broadcast(spanish.id, 'spanish', 'speaker-b');

    await request(`/admin/channels/${english.id}/regenerate-speaker-code`, { method: 'POST' });

    expect(isOnline(eventId, spanish.id)).toBe(true);
    expect(presence.holder(spanish.id)).toBe('speaker-b');
  });

  it('revokes after the write, so the new code is already in the response', async () => {
    await broadcast(english.id, 'english', 'speaker-a');

    const res = await request(`/admin/channels/${english.id}/regenerate-speaker-code`, {
      method: 'POST',
    });
    const body = (await res.json()) as { speakerCode: string };

    expect(body.speakerCode).not.toBe(english.speakerCode);
    expect(evictedSockets()).toEqual(['speaker-a']);
  });
});

describe('disabling and deleting a channel', () => {
  it('disabling closes that channel’s producer and leaves the others', async () => {
    await broadcast(english.id, 'english', 'speaker-a');
    await broadcast(spanish.id, 'spanish', 'speaker-b');

    await patch(`/admin/channels/${english.id}`, { enabled: false });

    expect(isOnline(eventId, english.id)).toBe(false);
    expect(isOnline(eventId, spanish.id)).toBe(true);
  });

  it('enabling a channel revokes nothing', async () => {
    await broadcast(english.id, 'english', 'speaker-a');

    await patch(`/admin/channels/${english.id}`, { enabled: true });

    expect(isOnline(eventId, english.id)).toBe(true);
    expect(evictedSockets()).toEqual([]);
  });

  it('renaming a channel revokes nothing', async () => {
    await broadcast(english.id, 'english', 'speaker-a');

    await patch(`/admin/channels/${english.id}`, { name: 'English (simultaneous)' });

    expect(isOnline(eventId, english.id)).toBe(true);
    expect(evictedSockets()).toEqual([]);
  });

  it('deleting closes that channel’s producer and evicts its speaker', async () => {
    await broadcast(english.id, 'english', 'speaker-a');

    const res = await request(`/admin/channels/${english.id}`, { method: 'DELETE' });

    expect(res.status).toBe(204);
    expect(isOnline(eventId, english.id)).toBe(false);
    expect(evictedSockets()).toEqual(['speaker-a']);
  });

  it('an action on a channel with no producer succeeds and changes nothing', async () => {
    const res = await patch(`/admin/channels/${english.id}`, { enabled: false });

    expect(res.status).toBe(200);
    expect(published).toEqual([]);
  });
});

describe('hiding a channel', () => {
  it('leaves the broadcaster on air and evicts nobody', async () => {
    await broadcast(english.id, 'english', 'speaker-a');
    published = [];

    const res = await patch(`/admin/channels/${english.id}`, { hidden: true });

    expect(res.status).toBe(200);
    expect(isOnline(eventId, english.id)).toBe(true);
    expect(published).toEqual([
      { type: 'visibility-changed', eventId, channelId: english.id, slug: 'english', hidden: true },
    ]);
  });

  it('publishes nothing for a write that does not change it', async () => {
    await patch(`/admin/channels/${english.id}`, { hidden: false, name: 'English 2' });

    expect(published).toEqual([]);
  });
});

describe('disabling a hidden channel', () => {
  it('ends the audio before the same write shows the channel again', async () => {
    await patch(`/admin/channels/${english.id}`, { hidden: true });
    await broadcast(english.id, 'english', 'speaker-a');
    const hiddenWhenClosed: Array<boolean | undefined> = [];
    const stop = notifications.subscribe((n) => {
      if (n.type === 'producer-closed') {
        hiddenWhenClosed.push(getChannelById(db, n.channelId)?.hidden);
      }
    });

    const res = await patch(`/admin/channels/${english.id}`, { hidden: false, enabled: false });
    stop();

    expect(await res.json()).toMatchObject({ hidden: false, enabled: false });
    expect(hiddenWhenClosed).toEqual([true]);
    expect(isOnline(eventId, english.id)).toBe(false);
    expect(evictedSockets()).toEqual(['speaker-a']);
  });
});

/**
 * Whoever turns a published fact into a message reads from the row whether guests may know
 * the channel, so the row has to be there for the last one.
 */
describe('deleting a broadcast', () => {
  const rowsWhenClosed = () => {
    const seen: boolean[] = [];
    const stop = notifications.subscribe((n) => {
      if (n.type === 'producer-closed') {
        seen.push(getChannelById(db, n.channelId) !== undefined);
      }
    });
    return { seen, stop };
  };

  it('ends the audio while the row still exists, for a channel and for an event', async () => {
    const { seen, stop } = rowsWhenClosed();
    await broadcast(english.id, 'english', 'speaker-a');
    await broadcast(spanish.id, 'spanish', 'speaker-b');

    await request(`/admin/channels/${english.id}`, { method: 'DELETE' });
    await request(`/admin/events/${eventId}`, { method: 'DELETE' });
    stop();

    expect(seen).toEqual([true, true]);
    expect(getChannelById(db, spanish.id)).toBeUndefined();
  });

  it('revokes nothing for an id that does not exist', async () => {
    expect((await request('/admin/channels/999999', { method: 'DELETE' })).status).toBe(404);
    expect((await request('/admin/events/999999', { method: 'DELETE' })).status).toBe(404);
    expect(published).toEqual([]);
  });
});

describe('regenerating a PIN', () => {
  /**
   * The case that forces the event-scoped variant: those listeners may hold no media at
   * all, so enumerating known peers would silently miss exactly who the regeneration is
   * meant to lock out.
   */
  it('publishes one room eviction rather than one per known peer', async () => {
    await broadcast(english.id, 'english', 'speaker-a');

    const res = await request(`/admin/events/${eventId}/regenerate-pin`, { method: 'POST' });

    expect(res.status).toBe(200);
    expect(roomEvictions()).toEqual([{ type: 'room-evicted', eventId, reason: 'access_revoked' }]);
    expect(evictedSockets()).toEqual([]);
  });

  it('closes every producer on the event and releases every claim', async () => {
    await broadcast(english.id, 'english', 'speaker-a');
    await broadcast(spanish.id, 'spanish', 'speaker-b');

    await request(`/admin/events/${eventId}/regenerate-pin`, { method: 'POST' });

    expect(isOnline(eventId, english.id)).toBe(false);
    expect(isOnline(eventId, spanish.id)).toBe(false);
    expect(presence.holder(english.id)).toBeUndefined();
    expect(presence.holder(spanish.id)).toBeUndefined();
  });

  it('publishes even when nobody was live, because listeners still hold the old PIN', async () => {
    await request(`/admin/events/${eventId}/regenerate-pin`, { method: 'POST' });

    expect(roomEvictions()).toHaveLength(1);
  });
});

describe('disabling and deleting an event', () => {
  it('disabling closes every producer on it', async () => {
    await broadcast(english.id, 'english', 'speaker-a');
    await broadcast(spanish.id, 'spanish', 'speaker-b');

    await patch(`/admin/events/${eventId}`, { enabled: false });

    expect(isOnline(eventId, english.id)).toBe(false);
    expect(isOnline(eventId, spanish.id)).toBe(false);
    expect(roomEvictions()).toHaveLength(1);
  });

  it('enabling an event revokes nothing', async () => {
    await broadcast(english.id, 'english', 'speaker-a');

    await patch(`/admin/events/${eventId}`, { enabled: true });

    expect(isOnline(eventId, english.id)).toBe(true);
    expect(roomEvictions()).toEqual([]);
    expect(evictedSockets()).toEqual([]);
  });

  it('deleting closes the room and evicts everyone on it', async () => {
    await broadcast(english.id, 'english', 'speaker-a');

    const res = await request(`/admin/events/${eventId}`, { method: 'DELETE' });

    expect(res.status).toBe(204);
    expect(isOnline(eventId, english.id)).toBe(false);
    expect(presence.holder(english.id)).toBeUndefined();
    expect(roomEvictions()).toHaveLength(1);
  });

  it('leaves another event’s audio alone', async () => {
    const other = createEvent(db, { name: 'Conference', enabled: true });
    const french = createChannel(db, other.id, { slug: 'french', name: 'French', enabled: true });
    await goLive({
      eventId: other.id,
      socketId: 'speaker-c',
      channelId: french.id,
      slug: 'french',
    });
    await broadcast(english.id, 'english', 'speaker-a');

    await patch(`/admin/events/${eventId}`, { enabled: false });

    expect(isOnline(other.id, french.id)).toBe(true);
  });
});
