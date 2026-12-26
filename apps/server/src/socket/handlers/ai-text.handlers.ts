import type { AiTextStatus, AiTextUpdate, StudioSettings } from '@hallspeak/contract/socket';
import type { SocketAuth } from '../../core/access';
import { setAiTextPanel } from '../../core/ai-text';
import { aiTextSetup, getChannelById, listChannels } from '../../core/channels.service';
import { presence } from '../../core/presence';
import type { Db } from '../../db/client';
import { AppError } from '../../lib/problem';

/** The subset of a socket or room these are emitted through; a real one satisfies it. */
export interface StudioSettingsTarget {
  emit(event: 'studio:settings', payload: StudioSettings): unknown;
}

/** The subset of Server the per-studio fan-out needs; a real Server satisfies it. */
export interface AiTextServer {
  to(room: string): StudioSettingsTarget & {
    emit(event: 'ai-text:status', payload: AiTextStatus): unknown;
    emit(event: 'ai-text:text', payload: AiTextUpdate): unknown;
  };
}

/** The channel comes from the caller's own authorization, as it does for a handover. */
export function showAiTextPanel(
  socket: { id: string },
  auth: SocketAuth,
  payload: { on: boolean },
): Record<string, never> {
  const { eventId, speakerChannelId } = auth;
  if (speakerChannelId === null) {
    throw new AppError('not_speaker', 'This session may not broadcast on this channel.');
  }
  setAiTextPanel({ eventId, channelId: speakerChannelId, socketId: socket.id }, payload.on);
  return {};
}

export function sendStudioSettings(db: Db, target: StudioSettingsTarget, channelId: number): void {
  const channel = getChannelById(db, channelId);
  if (!channel) {
    return;
  }
  const setup = aiTextSetup(channel);
  const source = setup && getChannelById(db, setup.sourceChannelId);
  target.emit('studio:settings', {
    hidden: channel.hidden,
    aiText: source ? { sourceName: source.name, targetLanguage: setup.targetLanguage } : null,
  });
}

/** A studio shows its source's name, so a change to one channel can concern another. */
export function broadcastStudioSettings(db: Db, io: AiTextServer, eventId: number): void {
  for (const { id } of listChannels(db, eventId)) {
    for (const studio of presence.studios(id)) {
      sendStudioSettings(db, io.to(studio.socketId), id);
    }
  }
}
