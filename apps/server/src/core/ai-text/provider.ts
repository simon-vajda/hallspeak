import type { AiTextKeyCheck, AiTextProviderId as ProviderId } from '@hallspeak/contract/schemas';
import type { AiTextUpdate } from '@hallspeak/contract/socket';
import type { z } from 'zod';
import type { OpusPacket } from '../media/tap';

export type AiTextProviderId = z.infer<typeof ProviderId>;

/** `unchecked` means the provider gave no answer, which says nothing about the key. */
export type KeyCheck = z.infer<typeof AiTextKeyCheck>['result'];

/**
 * Why a stream ended by itself.
 *
 * `refused` is a request the service will not take as it stands, such as a language it
 * dropped. `session_limit` is the ordinary end of a long stream, and a new one can follow
 * at once.
 */
export type StreamFailure =
  | 'key_rejected'
  | 'no_credit'
  | 'refused'
  | 'session_limit'
  | 'temporary';

export type TextUpdate = Omit<AiTextUpdate, 'stream'>;
export type ColumnText = TextUpdate['original'];

export interface TextStreamOptions {
  apiKey: string;
  targetLanguage: string;
  context: string | null;
  onText(update: TextUpdate): void;
  /** Called at most once, never after `close`, and after the last `onText`. */
  onFailure(failure: StreamFailure): void;
}

export interface TextStream {
  write(packet: OpusPacket): void;
  /** The source paused: settle the words heard so far without waiting for more audio. */
  finalize(): void;
  /** Settles what is still open, reports it, and ends the stream. */
  close(): void;
}

/**
 * One speech-to-text translation service. Nothing outside its own module may depend on the
 * service's names, error codes or limits, so another one can be added beside it.
 */
export interface AiTextProvider {
  checkKey(apiKey: string): Promise<KeyCheck>;
  /** Language codes the service can translate into. Rejects when it gives no usable answer. */
  targetLanguages(apiKey: string): Promise<string[]>;
  openStream(options: TextStreamOptions): TextStream;
}
