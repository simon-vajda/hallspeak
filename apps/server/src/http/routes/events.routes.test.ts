import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createChannel } from '../../core/channels.service';
import { createEvent } from '../../core/events.service';
import { goLive, startFakeMedia } from '../../core/media/testing';
import { presence } from '../../core/presence';
import type { Db } from '../../db/client';
import { createTestApi } from '../../testing/api';

let api: Awaited<ReturnType<typeof createTestApi>>['api'];
let db: Db;
let cleanup: () => void;

// Seeded once: none of these tests mutate rows.
let live: { pin: string; slug: string; speakerCode: string; channelId: number; eventId: number };
let disabledEvent: { pin: string };
let disabledChannel: { pin: string; slug: string; speakerCode: string };
let otherChannelCode: string;
let disabledVoice: { slug: string; speakerCode: string };
let voiceOfDisabledEvent: { slug: string; speakerCode: string };
let hiddenChannel: { slug: string; speakerCode: string; id: number };

beforeAll(async () => {
  ({ api, db, cleanup } = await createTestApi());

  const event = createEvent(db, { name: 'Sunday Service', description: 'Weekly', enabled: true });
  const english = createChannel(db, event.id, { slug: 'english', name: 'English', enabled: true });
  const spanish = createChannel(db, event.id, { slug: 'spanish', name: 'Spanish', enabled: true });
  const off = createChannel(db, event.id, { slug: 'german', name: 'German' });
  live = {
    pin: event.pin,
    slug: 'english',
    speakerCode: english.speakerCode,
    channelId: english.id,
    eventId: event.id,
  };
  otherChannelCode = spanish.speakerCode;
  disabledChannel = { pin: event.pin, slug: 'german', speakerCode: off.speakerCode };

  const nextMonth = createEvent(db, { name: 'Next Month' });
  disabledEvent = { pin: nextMonth.pin };

  const voiceOf = (eventId: number, sourceChannelId: number) =>
    createChannel(db, eventId, {
      slug: 'polish',
      name: 'Polish',
      kind: 'ai_voice',
      aiVoice: { sourceChannelId, targetLanguage: 'pl', voice: null },
    });
  disabledVoice = voiceOf(event.id, english.id);
  const later = createChannel(db, nextMonth.id, { slug: 'english', name: 'English' });
  voiceOfDisabledEvent = voiceOf(nextMonth.id, later.id);

  hiddenChannel = createChannel(db, event.id, {
    slug: 'original',
    name: 'Original',
    enabled: true,
    hidden: true,
  });
});

afterAll(() => {
  cleanup();
});

describe('GET /events/{pin}', () => {
  it('returns the event with its enabled channels only', async () => {
    const res = await api.request(`/events/${live.pin}`);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      pin: live.pin,
      name: 'Sunday Service',
      description: 'Weekly',
      channels: [
        { slug: 'english', name: 'English', kind: 'interpreted', online: false },
        { slug: 'spanish', name: 'Spanish', kind: 'interpreted', online: false },
      ],
    });
  });

  // Liveness is producer existence, not the claim: an interpreter with the studio open
  // and nothing produced must not read as live to a guest.
  it('reports a channel offline while a speaker only holds the claim', async () => {
    presence.take({
      eventId: live.eventId,
      channelId: live.channelId,
      sessionId: 'studio-x',
      socketId: 'socket-x',
    });
    try {
      const res = await api.request(`/events/${live.pin}`);
      const body = (await res.json()) as { channels: { slug: string; online: boolean }[] };

      expect(body.channels.find((c) => c.slug === 'english')?.online).toBe(false);
    } finally {
      presence.release('socket-x');
    }
  });

  it('reports a channel online once a producer exists on it', async () => {
    const stopMedia = await startFakeMedia();
    try {
      await goLive({
        eventId: live.eventId,
        socketId: 'socket-x',
        channelId: live.channelId,
        slug: 'english',
      });

      const res = await api.request(`/events/${live.pin}`);
      const body = (await res.json()) as { channels: { slug: string; online: boolean }[] };

      expect(body.channels.find((c) => c.slug === 'english')?.online).toBe(true);
      expect(body.channels.find((c) => c.slug === 'spanish')?.online).toBe(false);
    } finally {
      await stopMedia();
    }
  });

  it('rejects a malformed pin before it reaches the database', async () => {
    expect((await api.request('/events/12345')).status).toBe(400);
  });
});

describe('404 parity', () => {
  it('answers identically for a missing pin, a disabled event and a disabled channel', async () => {
    const missing = await api.request('/events/000000');
    const disabled = await api.request(`/events/${disabledEvent.pin}`);
    const channelOff = await api.request(`/events/${disabledChannel.pin}/${disabledChannel.slug}`);

    expect(missing.status).toBe(404);
    expect(disabled.status).toBe(404);
    expect(channelOff.status).toBe(404);

    const bodies = await Promise.all([missing.text(), disabled.text(), channelOff.text()]);
    expect(bodies[0]).toBe(bodies[1]);
    expect(bodies[1]).toBe(bodies[2]);
  });
});

describe('a hidden channel', () => {
  it('is missing from the event and answers byte for byte like an unknown slug', async () => {
    const stopMedia = await startFakeMedia();
    try {
      await goLive({
        eventId: live.eventId,
        socketId: 'socket-h',
        channelId: hiddenChannel.id,
        slug: hiddenChannel.slug,
      });
      const event = await api.request(`/events/${live.pin}`);
      expect(await event.text()).not.toContain('riginal');

      const unknown = await api.request(`/events/${live.pin}/klingon`);
      const answer = { status: unknown.status, body: await unknown.text() };
      for (const query of ['', '?speaker_code=', '?speaker_code=nope']) {
        const res = await api.request(`/events/${live.pin}/original${query}`);
        expect({ status: res.status, body: await res.text() }).toEqual(answer);
      }
    } finally {
      await stopMedia();
    }
  });

  it('opens for its own speaker code', async () => {
    const res = await api.request(
      `/events/${live.pin}/original?speaker_code=${hiddenChannel.speakerCode}`,
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ channel: { slug: 'original' }, role: 'speaker' });
  });
});

describe('GET /events/{pin}/{slug}', () => {
  it('returns role listener without a code', async () => {
    const res = await api.request(`/events/${live.pin}/${live.slug}`);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      event: { pin: live.pin, name: 'Sunday Service' },
      channel: { slug: 'english', name: 'English', kind: 'interpreted', online: false },
      role: 'listener',
    });
  });

  it('returns role speaker for the matching code', async () => {
    const res = await api.request(
      `/events/${live.pin}/${live.slug}?speaker_code=${live.speakerCode}`,
    );
    const body = (await res.json()) as { role: string };

    expect(res.status).toBe(200);
    expect(body.role).toBe('speaker');
  });

  it('rejects a code belonging to a different channel with 403', async () => {
    const res = await api.request(
      `/events/${live.pin}/${live.slug}?speaker_code=${otherChannelCode}`,
    );

    expect(res.status).toBe(403);
  });

  it('rejects a nonsense code with 403', async () => {
    const res = await api.request(`/events/${live.pin}/${live.slug}?speaker_code=nope`);

    expect(res.status).toBe(403);
  });

  // A disabled channel must not confirm that the code was right.
  it('answers 404, not 403, for a valid code on a disabled channel', async () => {
    const res = await api.request(
      `/events/${disabledChannel.pin}/${disabledChannel.slug}?speaker_code=${disabledChannel.speakerCode}`,
    );

    expect(res.status).toBe(404);
  });

  it('tells the current code of a disabled AI voice that it is switched off', async () => {
    const res = await api.request(
      `/events/${live.pin}/polish?speaker_code=${disabledVoice.speakerCode}`,
    );

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      code: 'channel_disabled',
      message: 'Polish is switched off',
    });
  });

  it('tells it for a hidden AI voice too, and still only with its current code', async () => {
    const hidden = createChannel(db, live.eventId, {
      slug: 'czech',
      name: 'Czech',
      hidden: true,
      kind: 'ai_voice',
      aiVoice: { sourceChannelId: hiddenChannel.id, targetLanguage: 'cs', voice: null },
    });
    const path = `/events/${live.pin}/czech`;

    expect((await api.request(`${path}?speaker_code=${hidden.speakerCode}`)).status).toBe(403);
    expect((await api.request(path)).status).toBe(404);
    expect((await api.request(`${path}?speaker_code=nope`)).status).toBe(404);
  });

  it('gives a disabled AI voice away to nobody else', async () => {
    const answerTo = async (path: string) => {
      const res = await api.request(path);
      return { status: res.status, body: await res.text() };
    };
    const unknown = await answerTo(`/events/${live.pin}/klingon`);

    for (const path of [
      `/events/${live.pin}/polish`,
      `/events/${live.pin}/polish?speaker_code=`,
      `/events/${live.pin}/polish?speaker_code=nope`,
      `/events/${live.pin}/polish?speaker_code=${live.speakerCode}`,
      `/events/${disabledEvent.pin}/polish?speaker_code=${voiceOfDisabledEvent.speakerCode}`,
    ]) {
      expect(await answerTo(path)).toEqual(unknown);
    }
  });

  it('answers 404 for an unknown slug', async () => {
    expect((await api.request(`/events/${live.pin}/klingon`)).status).toBe(404);
  });
});
