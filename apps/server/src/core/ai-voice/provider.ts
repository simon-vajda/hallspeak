import type { AiKeyCheck, AiVoiceOptions, AiVoiceProviderId } from '@hallspeak/contract/schemas';
import type { z } from 'zod';

export type VoiceProviderId = z.infer<typeof AiVoiceProviderId>;

/** `unchecked` means the provider gave no answer, which says nothing about the key. */
export type KeyCheck = z.infer<typeof AiKeyCheck>['result'];

/** The first voice is the one a new channel starts with. */
export type VoiceOptions = z.infer<typeof AiVoiceOptions>;

/**
 * One speech-to-speech translation service. Nothing outside its own modules may depend on the
 * service's names, error codes or limits, so another one can be added beside it.
 */
export interface AiVoiceProvider {
  checkKey(apiKey: string): Promise<KeyCheck>;
  options: VoiceOptions;
}
