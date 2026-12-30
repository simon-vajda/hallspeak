import { z } from 'zod';
import { env } from '../../env';
import type { KeyCheck, VoiceOptions } from './provider';

export const GEMINI_MODEL = 'models/gemini-4-live-translate';
export const GEMINI_ORIGIN =
  env.AI_VOICE_TEST_ENDPOINT ?? 'https://generativelanguage.googleapis.com';

/** Below the browser's patience and far above what an answer takes. */
const TIMEOUT_MS = 8_000;

/**
 * Google publishes these on the guide page of its live translation model and has no endpoint
 * that lists them. Norwegian has a second code, `nb`, for the same language.
 */
export const GEMINI_LANGUAGES: VoiceOptions['languages'] = [
  'af',
  'ak',
  'sq',
  'am',
  'ar',
  'hy',
  'az',
  'eu',
  'be',
  'bn',
  'bg',
  'my',
  'ca',
  'zh-Hans',
  'zh-Hant',
  'hr',
  'cs',
  'da',
  'nl',
  'en',
  'et',
  'fil',
  'fi',
  'fr',
  'gl',
  'ka',
  'de',
  'el',
  'gu',
  'ha',
  'he',
  'hi',
  'hu',
  'is',
  'id',
  'it',
  'ja',
  'jv',
  'kn',
  'kk',
  'km',
  'rw',
  'ko',
  'lo',
  'lv',
  'lt',
  'mk',
  'ms',
  'ml',
  'mr',
  'mn',
  'ne',
  'no',
  'fa',
  'pl',
  'pt-BR',
  'pt-PT',
  'pa',
  'ro',
  'ru',
  'sr',
  'sd',
  'si',
  'sk',
  'sl',
  'es',
  'su',
  'sw',
  'sv',
  'ta',
  'te',
  'th',
  'tr',
  'uk',
  'ur',
  'uz',
  'vi',
  'zu',
];

/** Preset voices that stay pleasant over an hour of speech. */
export const GEMINI_VOICES: VoiceOptions['voices'] = [
  { id: 'Kore', description: 'calm female voice' },
  { id: 'Aoede', description: 'light female voice' },
  { id: 'Sulafat', description: 'warm female voice' },
  { id: 'Charon', description: 'even male voice' },
  { id: 'Iapetus', description: 'clear male voice' },
  { id: 'Algieba', description: 'smooth male voice' },
];

const Refusal = z.object({
  error: z.object({ details: z.array(z.looseObject({ reason: z.string().optional() })) }),
});

/** An invalid key is a 400, which it shares with every other malformed request. */
async function namesAnInvalidKey(response: Response): Promise<boolean> {
  const refusal = Refusal.safeParse(await response.json());
  return (
    refusal.success && refusal.data.error.details.some(({ reason }) => reason === 'API_KEY_INVALID')
  );
}

export async function checkGeminiKey(apiKey: string): Promise<KeyCheck> {
  try {
    const response = await fetch(`${GEMINI_ORIGIN}/v1beta/${GEMINI_MODEL}`, {
      headers: { 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) {
      return 'accepted';
    }
    const rejected =
      response.status === 401 ||
      response.status === 403 ||
      (response.status === 400 && (await namesAnInvalidKey(response)));
    return rejected ? 'rejected' : 'unchecked';
  } catch {
    return 'unchecked';
  }
}
