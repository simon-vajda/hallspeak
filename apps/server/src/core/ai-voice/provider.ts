import type { AiKeyCheck, AiVoicePresets, AiVoiceProviderId } from '@hallspeak/contract/schemas';
import type { z } from 'zod';

export type VoiceProviderId = z.infer<typeof AiVoiceProviderId>;

/** `unchecked` means the provider gave no answer, which says nothing about the key. */
export type KeyCheck = z.infer<typeof AiKeyCheck>['result'];

export type PresetVoice = z.infer<typeof AiVoicePresets>['voices'][number];

/**
 * One speech-to-speech translation service. Nothing outside its own modules may depend on the
 * service's names, error codes or limits, so another one can be added beside it.
 */
export interface AiVoiceProvider {
  checkKey(apiKey: string): Promise<KeyCheck>;
  languages: string[];
  /** The first one is what a new channel starts with. Rejects without a usable answer. */
  presetVoices(apiKey: string): Promise<PresetVoice[]>;
}
