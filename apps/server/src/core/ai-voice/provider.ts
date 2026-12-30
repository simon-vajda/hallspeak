import type { AiKeyCheck, AiVoicePresets, AiVoiceProviderId } from '@hallspeak/contract/schemas';
import type { AiTextUpdate } from '@hallspeak/contract/socket';
import type { z } from 'zod';

export type VoiceProviderId = z.infer<typeof AiVoiceProviderId>;

/** `unchecked` means the provider gave no answer, which says nothing about the key. */
export type KeyCheck = z.infer<typeof AiKeyCheck>['result'];

export type PresetVoice = z.infer<typeof AiVoicePresets>['voices'][number];

/**
 * Why a session ended by itself.
 *
 * `refused` is a request the service will not take as it stands, such as a language it
 * dropped. An admin has to act on `key_rejected` and `no_credit`; the rest may pass.
 */
export type VoiceFailure = 'key_rejected' | 'no_credit' | 'refused' | 'temporary';

/** Words of the speaker and of the voice, in the shape control pages receive them. */
export type VoiceWords = Omit<AiTextUpdate, 'stream'>;

export interface VoiceSessionOptions {
  apiKey: string;
  targetLanguage: string;
  /** Null imitates whoever is speaking. */
  voice: string | null;
  context: string | null;
  onReady(): void;
  /** Raw mono sound at 24 kHz, silence included. */
  onSound(sound: Int16Array): void;
  onWords(words: VoiceWords): void;
  /** The service is about to end the session, which stays usable until then. */
  onExpiring(remainingMs: number): void;
  /** Called at most once and never after `close`; nothing else is called after it. */
  onFailure(failure: VoiceFailure): void;
}

export interface VoiceSession {
  /**
   * Raw mono sound at 16 kHz, at the pace it was spoken. Silence has to be written too: the
   * service holds back the last words of a sentence until it hears that the speaker stopped.
   */
  write(sound: Int16Array): void;
  close(): void;
}

/**
 * One speech-to-speech translation service. Nothing outside its own modules may depend on the
 * service's names, error codes or limits, so another one can be added beside it.
 */
export interface AiVoiceProvider {
  checkKey(apiKey: string): Promise<KeyCheck>;
  languages: string[];
  /** The first one is what a new channel starts with. Rejects without a usable answer. */
  presetVoices(apiKey: string): Promise<PresetVoice[]>;
  openSession(options: VoiceSessionOptions): VoiceSession;
}
