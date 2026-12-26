export type AiTextProviderId = 'soniox';

/** `unchecked` means the provider gave no answer, which says nothing about the key. */
export type KeyCheck = 'accepted' | 'rejected' | 'unchecked';

/**
 * One speech-to-text translation service. Nothing outside its own module may depend on the
 * service's names, error codes or limits, so another one can be added beside it.
 */
export interface AiTextProvider {
  checkKey(apiKey: string): Promise<KeyCheck>;
  /** Language codes the service can translate into. Rejects when it gives no usable answer. */
  targetLanguages(apiKey: string): Promise<string[]>;
}
