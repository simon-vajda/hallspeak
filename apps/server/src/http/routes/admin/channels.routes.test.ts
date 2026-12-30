import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createChannel, updateChannel } from '../../../core/channels.service';
import { createEvent } from '../../../core/events.service';
import type { Db } from '../../../db/client';
import { type ApiRequest, createTestApi } from '../../../testing/api';

let db: Db;
let cleanup: () => void;
// Every /admin route is behind requireAdmin; drop this and the whole file 401s.
let request: ApiRequest;

beforeAll(async () => {
  const created = await createTestApi();
  ({ db, cleanup } = created);
  request = await created.signInAsAdmin();
});

afterAll(() => {
  cleanup();
});

function seedChannel(slug = 'english') {
  const event = createEvent(db, { name: 'Sunday' });
  return createChannel(db, event.id, { slug, name: 'English' });
}

const patch = (path: string, body: unknown) =>
  request(path, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('PATCH /admin/channels/{id}', () => {
  it('edits the name and the enabled flag', async () => {
    const channel = seedChannel();

    const res = await patch(`/admin/channels/${channel.id}`, {
      name: 'English (simultaneous)',
      enabled: true,
    });
    const body = (await res.json()) as { name: string; enabled: boolean; slug: string };

    expect(res.status).toBe(200);
    expect(body).toMatchObject({ name: 'English (simultaneous)', enabled: true, slug: 'english' });
  });

  // The wire schema has no slug field, so sending one is a 400 rather than a no-op.
  it('rejects an attempt to change the slug', async () => {
    const channel = seedChannel('spanish');

    const res = await patch(`/admin/channels/${channel.id}`, { slug: 'espanol' });
    const after = await request(`/admin/events/${channel.eventId}`);
    const event = (await after.json()) as { channels: { slug: string }[] };

    expect(res.status).toBe(400);
    expect(event.channels[0]?.slug).toBe('spanish');
  });

  it('answers 404 for an unknown channel', async () => {
    expect((await patch('/admin/channels/999999', { name: 'x' })).status).toBe(404);
  });
});

describe('PATCH /admin/channels/{id} hidden and AI text', () => {
  function seedPair() {
    const event = createEvent(db, { name: 'Sunday' });
    const source = createChannel(db, event.id, { slug: 'original', name: 'Original' });
    const target = createChannel(db, event.id, { slug: 'english', name: 'English' });
    return { source, target };
  }

  it('stores and returns the setup, and clears it when the channel is hidden', async () => {
    const { source, target } = seedPair();
    const aiText = { sourceChannelId: source.id, targetLanguage: 'en' };

    const set = await patch(`/admin/channels/${target.id}`, { aiText });
    expect(set.status).toBe(200);
    expect(await set.json()).toMatchObject({ hidden: false, aiText });

    const hidden = await patch(`/admin/channels/${target.id}`, { hidden: true });
    expect(await hidden.json()).toMatchObject({ hidden: true, aiText: null });
  });

  it('answers 400 when the combination or the source is not allowed', async () => {
    const { source, target } = seedPair();

    for (const body of [
      { hidden: true, aiText: { sourceChannelId: source.id, targetLanguage: 'en' } },
      { aiText: { sourceChannelId: target.id, targetLanguage: 'en' } },
      { aiText: { sourceChannelId: source.id, targetLanguage: 'not a code' } },
    ]) {
      const res = await patch(`/admin/channels/${target.id}`, body);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ code: expect.any(String) });
    }
  });
});

describe('AI voice channels', () => {
  const post = (path: string, body: unknown) =>
    request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('creates one, answers with its setup and never lets the kind change', async () => {
    const source = seedChannel('original');
    const aiVoice = { sourceChannelId: source.id, targetLanguage: 'de', voice: 'Kore' };

    const created = await post(`/admin/events/${source.eventId}/channels`, {
      slug: 'german',
      name: 'German',
      kind: 'ai_voice',
      aiVoice,
    });
    const body = (await created.json()) as { id: number };

    expect(created.status).toBe(201);
    expect(body).toMatchObject({ kind: 'ai_voice', aiVoice, aiText: null });
    expect((await patch(`/admin/channels/${body.id}`, { kind: 'interpreted' })).status).toBe(400);
  });

  it('edits the voice and answers with a missing source after its deletion', async () => {
    const source = seedChannel('original');
    const german = createChannel(db, source.eventId, {
      slug: 'german',
      name: 'German',
      kind: 'ai_voice',
      aiVoice: { sourceChannelId: source.id, targetLanguage: 'de', voice: 'Kore' },
    });

    const edited = await patch(`/admin/channels/${german.id}`, {
      aiVoice: { sourceChannelId: source.id, targetLanguage: 'pl', voice: null },
    });
    expect(await edited.json()).toMatchObject({
      aiVoice: { sourceChannelId: source.id, targetLanguage: 'pl', voice: null },
    });

    await request(`/admin/channels/${source.id}`, { method: 'DELETE' });
    const event = (await (await request(`/admin/events/${source.eventId}`)).json()) as {
      channels: object[];
    };
    expect(event.channels).toMatchObject([
      { kind: 'ai_voice', aiVoice: { sourceChannelId: null, targetLanguage: 'pl', voice: null } },
    ]);
  });
});

describe('POST /admin/channels/{id}/regenerate-speaker-code', () => {
  it('replaces the code, invalidating the old one immediately', async () => {
    const channel = seedChannel('french');

    const res = await request(`/admin/channels/${channel.id}/regenerate-speaker-code`, {
      method: 'POST',
    });
    const body = (await res.json()) as { speakerCode: string };

    expect(res.status).toBe(200);
    expect(body.speakerCode).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(body.speakerCode).not.toBe(channel.speakerCode);
  });

  it('ends an interpreted broadcast, and leaves an AI voice on air without its old pages', async () => {
    const { isOnline } = await import('../../../core/media');
    const { goLive, startFakeMedia } = await import('../../../core/media/testing');
    const { startAiVoices, stopAiVoices } = await import('../../../core/ai-voice');
    const { notifications } = await import('../../../core/notifications');
    const { presence } = await import('../../../core/presence');
    const source = seedChannel('regenerated-source');
    updateChannel(db, source.id, { enabled: true });
    const voice = createChannel(db, source.eventId, {
      slug: 'regenerated-voice',
      name: 'Voice',
      enabled: true,
      kind: 'ai_voice',
      aiVoice: { sourceChannelId: source.id, targetLanguage: 'de', voice: null },
    });
    const { eventId } = source;
    const evicted: string[] = [];
    const unsubscribe = notifications.subscribe((fact) => {
      if (fact.type === 'peer-evicted') {
        evicted.push(fact.socketId);
      }
    });
    const stopMedia = await startFakeMedia();
    startAiVoices(db);
    const regenerate = (id: number) =>
      request(`/admin/channels/${id}/regenerate-speaker-code`, { method: 'POST' });
    try {
      await goLive({ eventId, socketId: 'speaker', channelId: source.id, slug: source.slug });
      await vi.waitFor(() => expect(isOnline(eventId, voice.id)).toBe(true));
      presence.registerStudio({
        eventId,
        channelId: voice.id,
        sessionId: 'control-page',
        socketId: 'control',
      });

      await regenerate(voice.id);
      expect(evicted).toEqual(['control']);
      expect(isOnline(eventId, voice.id)).toBe(true);

      await regenerate(source.id);
      expect(evicted).toEqual(['control', 'speaker']);
      expect(isOnline(eventId, source.id)).toBe(false);
    } finally {
      unsubscribe();
      stopAiVoices();
      await stopMedia();
      presence.release('control');
      presence.release('speaker');
    }
  });

  it('answers 404 for an unknown channel', async () => {
    const res = await request('/admin/channels/999999/regenerate-speaker-code', {
      method: 'POST',
    });

    expect(res.status).toBe(404);
  });
});

describe('DELETE /admin/channels/{id}', () => {
  it('deletes the channel but not its event', async () => {
    const channel = seedChannel('german');

    expect((await request(`/admin/channels/${channel.id}`, { method: 'DELETE' })).status).toBe(204);
    expect((await request(`/admin/events/${channel.eventId}`)).status).toBe(200);
  });

  it('answers 404 for an unknown channel', async () => {
    expect((await request('/admin/channels/999999', { method: 'DELETE' })).status).toBe(404);
  });
});
