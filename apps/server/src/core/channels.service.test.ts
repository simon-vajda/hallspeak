import { describe, expect, it } from 'vitest';
import type { ChannelRow } from '../db/schema';
import { createTestDb } from '../db/testing';
import {
  aiVoiceSetup,
  type ChannelInput,
  createChannel,
  deleteChannel,
  findEnabledChannelBySpeakerCode,
  findOpenChannelBySlug,
  getChannelById,
  listChannels,
  listGuestChannels,
  regenerateSpeakerCode,
  updateChannel,
} from './channels.service';
import { createEvent, deleteEvent } from './events.service';

describe('public lookups', () => {
  it('lists only enabled, visible channels', () => {
    const { db, cleanup } = createTestDb();
    try {
      const event = createEvent(db, { name: 'Sunday', enabled: true });
      const english = createChannel(db, event.id, {
        slug: 'english',
        name: 'English',
        enabled: true,
      });
      createChannel(db, event.id, { slug: 'spanish', name: 'Spanish' });
      createChannel(db, event.id, {
        slug: 'original',
        name: 'Original',
        enabled: true,
        hidden: true,
      });

      expect(listGuestChannels(db, event.id).map((c) => c.id)).toEqual([english.id]);
      expect(listChannels(db, event.id)).toHaveLength(3);
    } finally {
      cleanup();
    }
  });

  it('scopes a slug lookup to its own event', () => {
    const { db, cleanup } = createTestDb();
    try {
      const a = createEvent(db, { name: 'A', enabled: true });
      const b = createEvent(db, { name: 'B', enabled: true });
      createChannel(db, a.id, { slug: 'english', name: 'English', enabled: true });

      expect(findOpenChannelBySlug(db, a.id, 'english')).toBeDefined();
      expect(findOpenChannelBySlug(db, b.id, 'english')).toBeUndefined();
    } finally {
      cleanup();
    }
  });

  it('does not resolve a speaker code for a disabled channel', () => {
    const { db, cleanup } = createTestDb();
    try {
      const event = createEvent(db, { name: 'Sunday', enabled: true });
      const channel = createChannel(db, event.id, { slug: 'english', name: 'English' });

      expect(findEnabledChannelBySpeakerCode(db, channel.speakerCode)).toBeUndefined();

      updateChannel(db, channel.id, { enabled: true });

      expect(findEnabledChannelBySpeakerCode(db, channel.speakerCode)?.id).toBe(channel.id);
    } finally {
      cleanup();
    }
  });
});

describe('mutations', () => {
  it('regenerates a speaker code, invalidating the old one', () => {
    const { db, cleanup } = createTestDb();
    try {
      const event = createEvent(db, { name: 'Sunday', enabled: true });
      const channel = createChannel(db, event.id, {
        slug: 'english',
        name: 'English',
        enabled: true,
      });
      const oldCode = channel.speakerCode;

      const updated = regenerateSpeakerCode(db, channel.id);

      expect(updated?.speakerCode).not.toBe(oldCode);
      expect(findEnabledChannelBySpeakerCode(db, oldCode)).toBeUndefined();
    } finally {
      cleanup();
    }
  });

  it('never changes a slug', () => {
    const { db, cleanup } = createTestDb();
    try {
      const event = createEvent(db, { name: 'Sunday' });
      const channel = createChannel(db, event.id, { slug: 'english', name: 'English' });

      updateChannel(db, channel.id, { name: 'English (simultaneous)' });

      expect(getChannelById(db, channel.id)?.slug).toBe('english');
      expect(getChannelById(db, channel.id)?.name).toBe('English (simultaneous)');
    } finally {
      cleanup();
    }
  });
});

describe('hidden and AI text', () => {
  function seed() {
    const { db, cleanup } = createTestDb();
    const event = createEvent(db, { name: 'Sunday', enabled: true });
    const add = (slug: string, eventId = event.id) =>
      createChannel(db, eventId, { slug, name: slug, enabled: true });
    return { db, cleanup, event, add };
  }

  const setup = (sourceChannelId: number) => ({ sourceChannelId, targetLanguage: 'en' });

  it('starts visible and without AI text', () => {
    const { cleanup, add } = seed();
    try {
      expect(add('english')).toMatchObject({
        hidden: false,
        aiTextSourceId: null,
        aiTextLanguage: null,
      });
    } finally {
      cleanup();
    }
  });

  it('drops the AI text of a channel that becomes hidden', () => {
    const { db, cleanup, add } = seed();
    try {
      const source = add('original');
      const english = add('english');
      updateChannel(db, english.id, { aiText: setup(source.id) });
      expect(getChannelById(db, english.id)).toMatchObject({
        aiTextSourceId: source.id,
        aiTextLanguage: 'en',
      });

      updateChannel(db, english.id, { hidden: true });

      expect(getChannelById(db, english.id)).toMatchObject({
        hidden: true,
        aiTextSourceId: null,
        aiTextLanguage: null,
      });
    } finally {
      cleanup();
    }
  });

  it('refuses hidden and AI text together and leaves the row alone', () => {
    const { db, cleanup, add } = seed();
    try {
      const source = add('original');
      const english = add('english');

      expect(() =>
        updateChannel(db, english.id, { name: 'x', hidden: true, aiText: setup(source.id) }),
      ).toThrow('hidden');
      expect(getChannelById(db, english.id)).toEqual(english);

      updateChannel(db, english.id, { hidden: true });
      expect(() => updateChannel(db, english.id, { aiText: setup(source.id) })).toThrow('hidden');
      expect(
        updateChannel(db, english.id, { hidden: false, aiText: setup(source.id) })?.aiTextSourceId,
      ).toBe(source.id);
    } finally {
      cleanup();
    }
  });

  it('refuses a source that is not another channel of the same event', () => {
    const { db, cleanup, add } = seed();
    try {
      const english = add('english');
      const elsewhere = add('original', createEvent(db, { name: 'Other' }).id);

      for (const sourceId of [english.id, elsewhere.id, 999_999]) {
        expect(() => updateChannel(db, english.id, { aiText: setup(sourceId) })).toThrow('source');
      }
      expect(() =>
        createChannel(db, english.eventId, {
          slug: 'german',
          name: 'German',
          aiText: setup(elsewhere.id),
        }),
      ).toThrow('source');
    } finally {
      cleanup();
    }
  });

  it('accepts a hidden source and a source that has AI text itself', () => {
    const { db, cleanup, add } = seed();
    try {
      const original = add('original');
      const english = add('english');
      const german = add('german');
      updateChannel(db, original.id, { hidden: true });

      expect(updateChannel(db, english.id, { aiText: setup(original.id) })?.aiTextSourceId).toBe(
        original.id,
      );
      expect(updateChannel(db, german.id, { aiText: setup(english.id) })?.aiTextSourceId).toBe(
        english.id,
      );
    } finally {
      cleanup();
    }
  });

  it('turns AI text off only on the channels that used a deleted source', () => {
    const { db, cleanup, add } = seed();
    try {
      const original = add('original');
      const other = add('other');
      const english = add('english');
      const german = add('german');
      const french = add('french');
      updateChannel(db, english.id, { aiText: setup(original.id) });
      updateChannel(db, german.id, { aiText: setup(original.id) });
      updateChannel(db, french.id, { aiText: setup(other.id) });

      expect(deleteChannel(db, original.id)).toBe(true);

      for (const id of [english.id, german.id]) {
        expect(getChannelById(db, id)).toMatchObject({
          aiTextSourceId: null,
          aiTextLanguage: null,
        });
      }
      expect(getChannelById(db, french.id)?.aiTextSourceId).toBe(other.id);
    } finally {
      cleanup();
    }
  });

  it('deletes an event whose channels use each other', () => {
    const { db, cleanup, event, add } = seed();
    try {
      const original = add('original');
      const english = add('english');
      updateChannel(db, english.id, { aiText: setup(original.id) });
      updateChannel(db, original.id, { aiText: setup(english.id) });

      expect(deleteEvent(db, event.id)).toBe(true);
      expect(listChannels(db, event.id)).toEqual([]);
    } finally {
      cleanup();
    }
  });
});

describe('AI voice channels', () => {
  function seed() {
    const { db, cleanup } = createTestDb();
    const event = createEvent(db, { name: 'Sunday', enabled: true });
    const add = (slug: string, eventId = event.id) =>
      createChannel(db, eventId, { slug, name: slug, enabled: true });
    const voice = (slug: string, sourceChannelId: number, input: Partial<ChannelInput> = {}) =>
      createChannel(db, event.id, {
        slug,
        name: slug,
        enabled: true,
        kind: 'ai_voice',
        aiVoice: { sourceChannelId, targetLanguage: 'de', voice: 'Kore' },
        ...input,
      });
    return { db, cleanup, event, add, voice };
  }

  it('creates an interpreted channel unless told otherwise', () => {
    const { cleanup, add } = seed();
    try {
      const channel = add('english');

      expect(channel.kind).toBe('interpreted');
      expect(aiVoiceSetup(channel)).toBeNull();
    } finally {
      cleanup();
    }
  });

  it('stores the setup, unmuted, with a control code', () => {
    const { cleanup, add, voice } = seed();
    try {
      const source = add('original');
      const german = voice('german', source.id);

      expect(german).toMatchObject({ kind: 'ai_voice', voiceMuted: false });
      expect(german.speakerCode).toMatch(/^[A-Za-z0-9_-]{32}$/);
      expect(aiVoiceSetup(german)).toEqual({
        sourceChannelId: source.id,
        targetLanguage: 'de',
        voice: 'Kore',
      });
    } finally {
      cleanup();
    }
  });

  it("keeps the speaker's own voice as an empty voice name", () => {
    const { cleanup, add, voice } = seed();
    try {
      const source = add('original');
      const german = voice('german', source.id, {
        aiVoice: { sourceChannelId: source.id, targetLanguage: 'de', voice: null },
      });

      expect(aiVoiceSetup(german)?.voice).toBeNull();
    } finally {
      cleanup();
    }
  });

  it('needs a setup for an AI voice and refuses one for an interpreted channel', () => {
    const { db, cleanup, event, add, voice } = seed();
    try {
      const source = add('original');
      const aiVoice = { sourceChannelId: source.id, targetLanguage: 'de', voice: 'Kore' };

      expect(() => voice('german', source.id, { aiVoice: undefined })).toThrow('source');
      expect(() =>
        createChannel(db, event.id, { slug: 'french', name: 'French', aiVoice }),
      ).toThrow('interpreted');
      expect(() => updateChannel(db, source.id, { aiVoice })).toThrow('interpreted');
    } finally {
      cleanup();
    }
  });

  it('accepts only an interpreted channel of the same event as the source', () => {
    const { db, cleanup, add, voice } = seed();
    try {
      const source = add('original');
      const german = voice('german', source.id);
      const elsewhere = add('original', createEvent(db, { name: 'Other' }).id);

      expect(() => voice('polish', german.id)).toThrow('source');
      for (const sourceChannelId of [german.id, elsewhere.id, 999_999]) {
        expect(() =>
          updateChannel(db, german.id, {
            aiVoice: { sourceChannelId, targetLanguage: 'de', voice: 'Kore' },
          }),
        ).toThrow('source');
      }
      expect(aiVoiceSetup(getChannelById(db, german.id) as ChannelRow)?.sourceChannelId).toBe(
        source.id,
      );
    } finally {
      cleanup();
    }
  });

  it('keeps AI text and AI voices apart', () => {
    const { db, cleanup, add, voice } = seed();
    try {
      const source = add('original');
      const english = add('english');
      const german = voice('german', source.id);

      expect(() =>
        updateChannel(db, english.id, {
          aiText: { sourceChannelId: german.id, targetLanguage: 'en' },
        }),
      ).toThrow('source');
      expect(() =>
        updateChannel(db, german.id, {
          aiText: { sourceChannelId: source.id, targetLanguage: 'de' },
        }),
      ).toThrow('AI voice');
    } finally {
      cleanup();
    }
  });

  it('can be hidden without losing its setup', () => {
    const { db, cleanup, event, add, voice } = seed();
    try {
      const source = add('original');
      const german = voice('german', source.id, { hidden: true });

      expect(german.hidden).toBe(true);
      expect(aiVoiceSetup(german)?.sourceChannelId).toBe(source.id);
      expect(listGuestChannels(db, event.id).map((c) => c.id)).toEqual([source.id]);
    } finally {
      cleanup();
    }
  });

  it('keeps the channel, its language and its voice when the source is deleted', () => {
    const { db, cleanup, add, voice } = seed();
    try {
      const source = add('original');
      const german = voice('german', source.id);

      expect(deleteChannel(db, source.id)).toBe(true);

      expect(aiVoiceSetup(getChannelById(db, german.id) as ChannelRow)).toEqual({
        sourceChannelId: null,
        targetLanguage: 'de',
        voice: 'Kore',
      });
    } finally {
      cleanup();
    }
  });
});
