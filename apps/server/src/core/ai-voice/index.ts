import type { Db } from '../../db/client';
import { aiVoiceKey } from '../ai-settings';
import { aiVoiceProviders } from './registry';
import { AiVoices, type VoiceStatus } from './voices';

export { voiceStartedAt } from './on-air';
export type { ControlState, GuestVoiceState } from './state';
export type { VoiceStatus } from './voices';

let voices: AiVoices | null = null;

export function startAiVoices(db: Db): void {
  voices = new AiVoices({ db, key: aiVoiceKey, providers: aiVoiceProviders });
}

export function stopAiVoices(): void {
  voices?.close();
  voices = null;
}

/** Undefined for a channel that has no AI voice. */
export function aiVoiceStatus(channelId: number): VoiceStatus | undefined {
  return voices?.status(channelId);
}

export function muteAiVoice(channelId: number, muted: boolean): void {
  voices?.setMuted(channelId, muted);
}
