import type { AiTextUpdate, VoiceState } from '@hallspeak/contract/socket';
import type { SocketAuth } from '../../core/access';
import { aiVoiceStatus, muteAiVoice, voiceStartedAt } from '../../core/ai-voice';
import { aiVoiceSetup, getChannelById, listChannels } from '../../core/channels.service';
import { presence } from '../../core/presence';
import type { Db } from '../../db/client';
import { AppError } from '../../lib/problem';

/** The subset of a socket or room this is emitted through; a real one satisfies it. */
export interface VoiceStateTarget {
  emit(event: 'voice:state', payload: VoiceState): unknown;
}

/** The subset of Server the fan-out to control pages needs; a real Server satisfies it. */
export interface VoiceServer {
  to(room: string): VoiceStateTarget & {
    emit(event: 'voice:text', payload: AiTextUpdate): unknown;
  };
}

/** The channel comes from the caller's own authorization, as it does for a handover. */
export function muteVoice(auth: SocketAuth, payload: { muted: boolean }): Record<string, never> {
  if (auth.controlChannelId === null) {
    throw new AppError('not_operator', 'This session does not control an AI voice.');
  }
  muteAiVoice(auth.controlChannelId, payload.muted);
  return {};
}

export function sendVoiceState(db: Db, target: VoiceStateTarget, channelId: number): void {
  const channel = getChannelById(db, channelId);
  const setup = channel && aiVoiceSetup(channel);
  const status = aiVoiceStatus(channelId);
  if (!setup || !status) {
    return;
  }
  const source =
    setup.sourceChannelId === null ? undefined : getChannelById(db, setup.sourceChannelId);
  const startedAt = voiceStartedAt(channelId);
  target.emit('voice:state', {
    source:
      source && status.source !== 'missing' ? { name: source.name, state: status.source } : null,
    targetLanguage: setup.targetLanguage,
    condition: status.control,
    muted: status.muted,
    onAirMs: startedAt === undefined ? null : Math.max(0, Date.now() - startedAt),
  });
}

/** Every page of the channel, because several people may look after one voice together. */
export function broadcastVoiceState(db: Db, io: VoiceServer, channelId: number): void {
  for (const page of presence.studios(channelId)) {
    sendVoiceState(db, io.to(page.socketId), channelId);
  }
}

/** A control page shows its source's name, so a change to one channel can concern another. */
export function broadcastVoiceStates(db: Db, io: VoiceServer, eventId: number): void {
  for (const { id, kind } of listChannels(db, eventId)) {
    if (kind === 'ai_voice') {
      broadcastVoiceState(db, io, id);
    }
  }
}

export function broadcastVoiceWords(io: VoiceServer, channelId: number, words: AiTextUpdate): void {
  for (const page of presence.studios(channelId)) {
    io.to(page.socketId).emit('voice:text', words);
  }
}
