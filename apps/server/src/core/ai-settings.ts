import { readFileSync } from 'node:fs';
import { AiTextProviderId, AiVoiceProviderId } from '@hallspeak/contract/schemas';
import { z } from 'zod';
import { logger } from '../lib/log';
import { writePrivateJson } from '../lib/private-file';
import { notifications } from './notifications';

const log = logger('ai-settings');

const StoredKey = z.object({ apiKey: z.string().min(1), savedAt: z.int() });
/** Keyed by feature, so that each AI feature holds a key of its own. */
const Stored = z.object({
  aiText: StoredKey.extend({ provider: AiTextProviderId }).optional(),
  aiVoice: StoredKey.extend({ provider: AiVoiceProviderId }).optional(),
});
type TextKey = { provider: z.infer<typeof AiTextProviderId>; apiKey: string };
type VoiceKey = { provider: z.infer<typeof AiVoiceProviderId>; apiKey: string };

let file: string | null = null;
let stored: z.infer<typeof Stored> = {};

/**
 * Read once at boot. A damaged file is logged and then counts as no key, unlike a damaged
 * account file: it must not stop a server that carries audio, and losing it opens nothing.
 */
export function startAiSettings(path: string): void {
  file = path;
  stored = {};
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code !== 'ENOENT') {
      log.error({ err: cause, path }, 'cannot read the AI settings, continuing without a key');
    }
    return;
  }
  try {
    stored = Stored.parse(JSON.parse(raw));
  } catch {
    // Without the error: a JSON syntax error quotes the text around it, which is the key.
    log.error({ path }, 'the AI settings file is damaged, continuing without a key');
  }
}

function write(next: z.infer<typeof Stored>): void {
  if (file === null) {
    throw new Error('AI settings were not started');
  }
  writePrivateJson(file, next);
  stored = next;
}

/** What the admin may see. */
export function aiSettings() {
  return {
    aiText: {
      provider: stored.aiText?.provider ?? 'soniox',
      keySavedAt: stored.aiText?.savedAt ?? null,
    },
    aiVoice: {
      provider: stored.aiVoice?.provider ?? 'gemini',
      keySavedAt: stored.aiVoice?.savedAt ?? null,
    },
  };
}

export function aiTextKey(): TextKey | null {
  return stored.aiText ? { provider: stored.aiText.provider, apiKey: stored.aiText.apiKey } : null;
}

export function saveAiTextKey(key: TextKey): void {
  write({ ...stored, aiText: { ...key, savedAt: Date.now() } });
  notifications.publish({ type: 'ai-text-key-changed' });
}

export function removeAiTextKey(): void {
  write({ ...stored, aiText: undefined });
  notifications.publish({ type: 'ai-text-key-changed' });
}

export function aiVoiceKey(): VoiceKey | null {
  return stored.aiVoice
    ? { provider: stored.aiVoice.provider, apiKey: stored.aiVoice.apiKey }
    : null;
}

export function saveAiVoiceKey(key: VoiceKey): void {
  write({ ...stored, aiVoice: { ...key, savedAt: Date.now() } });
  notifications.publish({ type: 'ai-voice-key-changed' });
}

export function removeAiVoiceKey(): void {
  write({ ...stored, aiVoice: undefined });
  notifications.publish({ type: 'ai-voice-key-changed' });
}
