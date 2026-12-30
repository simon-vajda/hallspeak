import type { AiTextSetup as Setup, AiVoiceInput as VoiceInput } from '@hallspeak/contract/schemas';
import { and, asc, eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db } from '../db/client';
import { type ChannelRow, channels } from '../db/schema';
import { AppError } from '../lib/problem';
import { generateSpeakerCode } from './codes';

export type AiTextSetup = z.infer<typeof Setup>;
export type AiVoiceInput = z.infer<typeof VoiceInput>;
export type AiVoiceSetup = Omit<AiVoiceInput, 'sourceChannelId'> & {
  sourceChannelId: number | null;
};

export interface ChannelInput {
  slug: string;
  name: string;
  enabled?: boolean;
  hidden?: boolean;
  kind?: ChannelRow['kind'];
  aiText?: AiTextSetup | null;
  aiVoice?: AiVoiceInput;
}
export interface ChannelPatch {
  name?: string;
  enabled?: boolean;
  hidden?: boolean;
  aiText?: AiTextSetup | null;
  aiVoice?: AiVoiceInput;
}

const NO_AI_TEXT = { aiTextSourceId: null, aiTextLanguage: null } as const;

export function aiTextSetup(row: ChannelRow): AiTextSetup | null {
  return row.aiTextSourceId === null || row.aiTextLanguage === null
    ? null
    : { sourceChannelId: row.aiTextSourceId, targetLanguage: row.aiTextLanguage };
}

export function aiVoiceSetup(row: ChannelRow): AiVoiceSetup | null {
  return row.voiceLanguage === null
    ? null
    : {
        sourceChannelId: row.voiceSourceId,
        targetLanguage: row.voiceLanguage,
        voice: row.voiceName,
      };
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

/** Disabled ones too, so what it finds must not reach a guest. */
export function findChannelBySlug(db: Db, eventId: number, slug: string): ChannelRow | undefined {
  return db
    .select()
    .from(channels)
    .where(and(eq(channels.eventId, eventId), eq(channels.slug, slug)))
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

export function listAiVoiceChannels(db: Db): ChannelRow[] {
  return db.select().from(channels).where(eq(channels.kind, 'ai_voice')).all();
}

// --- writes -----------------------------------------------------------------

/**
 * The AI text columns a write should set. A hidden channel only carries the original
 * speech, so hiding one clears its setup, and asking for both at once is refused.
 */
function aiTextColumns(
  db: Db,
  channel: { id?: number; eventId: number; hidden: boolean; kind: ChannelRow['kind'] },
  aiText: AiTextSetup | null | undefined,
) {
  if (channel.kind === 'ai_voice' && aiText) {
    throw new AppError('ai_text_on_ai_voice', 'An AI voice channel cannot have AI text.');
  }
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
  if (!isInterpretedSibling(db, channel, aiText.sourceChannelId)) {
    throw new AppError(
      'invalid_ai_text_source',
      'The AI text source has to be another interpreted channel of the same event.',
    );
  }
  return { aiTextSourceId: aiText.sourceChannelId, aiTextLanguage: aiText.targetLanguage };
}

function isInterpretedSibling(
  db: Db,
  channel: { id?: number; eventId: number },
  sourceId: number,
): boolean {
  const source = getChannelById(db, sourceId);
  return (
    source?.eventId === channel.eventId && source.id !== channel.id && source.kind === 'interpreted'
  );
}

/** The AI voice columns a write should set. */
function aiVoiceColumns(
  db: Db,
  channel: { id?: number; eventId: number; kind: ChannelRow['kind'] },
  aiVoice: AiVoiceInput | undefined,
) {
  if (!aiVoice) {
    return {};
  }
  if (channel.kind === 'interpreted') {
    throw new AppError(
      'ai_voice_on_interpreted',
      'An interpreted channel cannot have an AI voice.',
    );
  }
  if (!isInterpretedSibling(db, channel, aiVoice.sourceChannelId)) {
    throw new AppError(
      'invalid_ai_voice_source',
      'The AI voice source has to be another interpreted channel of the same event.',
    );
  }
  return {
    voiceSourceId: aiVoice.sourceChannelId,
    voiceLanguage: aiVoice.targetLanguage,
    voiceName: aiVoice.voice,
  };
}

export function createChannel(
  db: Db,
  eventId: number,
  input: ChannelInput,
  generate: () => string = generateSpeakerCode,
): ChannelRow {
  const now = Date.now();
  const hidden = input.hidden ?? false;
  const kind = input.kind ?? 'interpreted';
  if (kind === 'ai_voice' && !input.aiVoice) {
    throw new AppError('ai_voice_setup_missing', 'An AI voice channel needs a source channel.');
  }
  return db
    .insert(channels)
    .values({
      eventId,
      slug: input.slug,
      name: input.name,
      speakerCode: generate(),
      enabled: input.enabled ?? false,
      hidden,
      kind,
      ...aiTextColumns(db, { eventId, hidden, kind }, input.aiText),
      ...aiVoiceColumns(db, { eventId, kind }, input.aiVoice),
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
}

/** No `slug` and no `kind` in ChannelPatch: both are immutable after creation. */
export function updateChannel(db: Db, id: number, patch: ChannelPatch): ChannelRow | undefined {
  const current = getChannelById(db, id);
  if (!current) {
    return undefined;
  }
  const { aiText, aiVoice, ...columns } = patch;
  const channel = {
    id,
    eventId: current.eventId,
    kind: current.kind,
    hidden: patch.hidden ?? current.hidden,
  };
  return db
    .update(channels)
    .set({
      ...columns,
      ...aiTextColumns(db, channel, aiText),
      ...aiVoiceColumns(db, channel, aiVoice),
      updatedAt: Date.now(),
    })
    .where(eq(channels.id, id))
    .returning()
    .get();
}

/** The operator's mute, which outlasts a broadcast and a restart. */
export function setVoiceMuted(db: Db, id: number, muted: boolean): void {
  db.update(channels)
    .set({ voiceMuted: muted, updatedAt: Date.now() })
    .where(and(eq(channels.id, id), eq(channels.kind, 'ai_voice')))
    .run();
}

export function deleteChannel(db: Db, id: number): boolean {
  return db.transaction((tx) => {
    tx.update(channels)
      .set({ ...NO_AI_TEXT, updatedAt: Date.now() })
      .where(eq(channels.aiTextSourceId, id))
      .run();
    tx.update(channels)
      .set({ voiceSourceId: null, updatedAt: Date.now() })
      .where(eq(channels.voiceSourceId, id))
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
