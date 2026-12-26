import type { OpusPacket } from '../media/tap';

export type AiTextProviderId = 'soniox';

/** `unchecked` means the provider gave no answer, which says nothing about the key. */
export type KeyCheck = 'accepted' | 'rejected' | 'unchecked';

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

export interface ColumnText {
  /** Words that are settled, to be added after the ones before them. */
  final: string;
  /** Words that may still change; each update replaces the last tail. */
  tail: string;
}

export interface TextUpdate {
  original: ColumnText;
  translation: ColumnText;
  /** The language the speaker was last heard in, or null before the service has said. */
  language: string | null;
}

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
