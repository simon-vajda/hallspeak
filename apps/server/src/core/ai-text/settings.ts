import { readFileSync } from 'node:fs';
import { AiTextProviderId } from '@hallspeak/contract/schemas';
import { z } from 'zod';
import { logger } from '../../lib/log';
import { writePrivateJson } from '../../lib/private-file';
import { notifications } from '../notifications';
import type { AiTextProviderId as ProviderId } from './provider';

const log = logger('ai-text');

const StoredKey = z.object({
  provider: AiTextProviderId,
  apiKey: z.string().min(1),
  savedAt: z.int(),
});
/** Keyed by feature, so that another AI feature can hold a key of its own. */
const Stored = z.object({ aiText: StoredKey.optional() });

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
  notifications.publish({ type: 'ai-text-key-changed' });
}

/** What the admin may see. */
export function aiTextSettings(): { provider: ProviderId; keySavedAt: number | null } {
  return {
    provider: stored.aiText?.provider ?? 'soniox',
    keySavedAt: stored.aiText?.savedAt ?? null,
  };
}

export function aiTextKey(): { provider: ProviderId; apiKey: string } | null {
  return stored.aiText ? { provider: stored.aiText.provider, apiKey: stored.aiText.apiKey } : null;
}

export function saveAiTextKey(key: { provider: ProviderId; apiKey: string }): void {
  write({ ...stored, aiText: { ...key, savedAt: Date.now() } });
}

export function removeAiTextKey(): void {
  write({ ...stored, aiText: undefined });
}
