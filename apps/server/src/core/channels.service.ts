import type { AiTextSetup as Setup } from '@hallspeak/contract/schemas';
import { and, asc, eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db } from '../db/client';
import { type ChannelRow, channels } from '../db/schema';
import { AppError } from '../lib/problem';
import { generateSpeakerCode } from './codes';

export type AiTextSetup = z.infer<typeof Setup>;

export interface ChannelInput {
  slug: string;
  name: string;
  enabled?: boolean;
  hidden?: boolean;
  aiText?: AiTextSetup | null;
}
export interface ChannelPatch {
  name?: string;
  enabled?: boolean;
  hidden?: boolean;
  aiText?: AiTextSetup | null;
}

const NO_AI_TEXT = { aiTextSourceId: null, aiTextLanguage: null } as const;

export function aiTextSetup(row: ChannelRow): AiTextSetup | null {
  return row.aiTextSourceId === null || row.aiTextLanguage === null
    ? null
    : { sourceChannelId: row.aiTextSourceId, targetLanguage: row.aiTextLanguage };
}

// --- public lookups ---------------------------------------------------------
// All filter on `enabled`: a disabled row must be indistinguishable from a missing one at
// the boundary, which is easiest to guarantee when the query cannot return it. A hidden
// channel is open to its speaker only, so what a caller may see of one depends on who asks:
// `core/access.ts` answers that for a slug.

/** What a guest may know about: enabled and not hidden. */
export function listGuestChannels(db: Db, eventId: number): ChannelRow[] {
  return db
    .select()
    .from(channels)
    .where(
      and(eq(channels.eventId, eventId), eq(channels.enabled, true), eq(channels.hidden, false)),
    )
    .orderBy(asc(channels.name))
    .all();
}

/** Hidden channels included. Answer a guest through `core/access.ts` instead. */
export function findOpenChannelBySlug(
  db: Db,
  eventId: number,
  slug: string,
): ChannelRow | undefined {
  return db
    .select()
    .from(channels)
    .where(and(eq(channels.eventId, eventId), eq(channels.slug, slug), eq(channels.enabled, true)))
    .get();
}

export function findEnabledChannelBySpeakerCode(db: Db, code: string): ChannelRow | undefined {
  return db
    .select()
    .from(channels)
    .where(and(eq(channels.speakerCode, code), eq(channels.enabled, true)))
    .get();
}

export function getChannelById(db: Db, id: number): ChannelRow | undefined {
  return db.select().from(channels).where(eq(channels.id, id)).get();
}

// --- admin reads ------------------------------------------------------------

export function listChannels(db: Db, eventId: number): ChannelRow[] {
  return db
    .select()
    .from(channels)
    .where(eq(channels.eventId, eventId))
    .orderBy(asc(channels.name))
    .all();
}

// --- writes -----------------------------------------------------------------

/**
 * The AI text columns a write should set. A hidden channel only carries the original
 * speech, so hiding one clears its setup, and asking for both at once is refused.
 */
function aiTextColumns(
  db: Db,
  channel: { id?: number; eventId: number; hidden: boolean },
  aiText: AiTextSetup | null | undefined,
) {
  if (channel.hidden) {
    if (aiText) {
      throw new AppError('ai_text_on_hidden', 'A hidden channel cannot have AI text.');
    }
    return NO_AI_TEXT;
  }
  if (aiText === undefined) {
    return {};
  }
  if (aiText === null) {
    return NO_AI_TEXT;
  }
  const source = getChannelById(db, aiText.sourceChannelId);
  if (source?.eventId !== channel.eventId || source.id === channel.id) {
    throw new AppError(
      'invalid_ai_text_source',
      'The AI text source has to be another channel of the same event.',
    );
  }
  return { aiTextSourceId: aiText.sourceChannelId, aiTextLanguage: aiText.targetLanguage };
}

export function createChannel(
  db: Db,
  eventId: number,
  input: ChannelInput,
  generate: () => string = generateSpeakerCode,
): ChannelRow {
  const now = Date.now();
  const hidden = input.hidden ?? false;
  return db
    .insert(channels)
    .values({
      eventId,
      slug: input.slug,
      name: input.name,
      speakerCode: generate(),
      enabled: input.enabled ?? false,
      hidden,
      ...aiTextColumns(db, { eventId, hidden }, input.aiText),
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
}

/** No `slug` in ChannelPatch: it is immutable after creation. */
export function updateChannel(db: Db, id: number, patch: ChannelPatch): ChannelRow | undefined {
  const current = getChannelById(db, id);
  if (!current) {
    return undefined;
  }
  const { aiText, ...columns } = patch;
  const channel = { id, eventId: current.eventId, hidden: patch.hidden ?? current.hidden };
  return db
    .update(channels)
    .set({ ...columns, ...aiTextColumns(db, channel, aiText), updatedAt: Date.now() })
    .where(eq(channels.id, id))
    .returning()
    .get();
}

export function deleteChannel(db: Db, id: number): boolean {
  return db.transaction((tx) => {
    tx.update(channels)
      .set({ ...NO_AI_TEXT, updatedAt: Date.now() })
      .where(eq(channels.aiTextSourceId, id))
      .run();
    return tx.delete(channels).where(eq(channels.id, id)).returning().all().length > 0;
  });
}

export function regenerateSpeakerCode(db: Db, id: number): ChannelRow | undefined {
  if (!getChannelById(db, id)) {
    return undefined;
  }
  return db
    .update(channels)
    .set({ speakerCode: generateSpeakerCode(), updatedAt: Date.now() })
    .where(eq(channels.id, id))
    .returning()
    .get();
}
