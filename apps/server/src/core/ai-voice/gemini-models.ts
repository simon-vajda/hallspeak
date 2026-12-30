import { z } from 'zod';
import { env } from '../../env';
import type { KeyCheck, PresetVoice } from './provider';

export const GEMINI_MODEL = 'models/gemini-4-live-translate';
export const GEMINI_ORIGIN =
  env.AI_VOICE_TEST_ENDPOINT ?? 'https://generativelanguage.googleapis.com';

/** Below the browser's patience and far above what an answer takes. */
const TIMEOUT_MS = 8_000;

/**
 * Google publishes these on the guide page of its live translation model and has no endpoint
 * that lists them. Norwegian has a second code, `nb`, for the same language.
 */
export const GEMINI_LANGUAGES: string[] = [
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

/**
 * Preset voices that stay pleasant over an hour of speech, out of more than 2,000. Every one
 * of them speaks every language, although Google files these under American English.
 */
const OFFERED_VOICES = ['Kore', 'Aoede', 'Sulafat', 'Charon', 'Iapetus', 'Algieba'];

const Voices = z.object({
  voices: z.array(
    z.object({
      display_name: z.string(),
      gender: z.string().default(''),
      description: z.string().default(''),
    }),
  ),
});

function request(path: string, apiKey: string): Promise<Response> {
  return fetch(`${GEMINI_ORIGIN}/v1beta/${path}`, {
    headers: { 'x-goog-api-key': apiKey },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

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
    const response = await request(GEMINI_MODEL, apiKey);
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

/** The offered voices that Google still lists, each with the first sentence it is described by. */
export async function geminiPresetVoices(apiKey: string): Promise<PresetVoice[]> {
  const response = await request('voices?type=prebuilt&language_code=en-US&page_size=1000', apiKey);
  if (!response.ok) {
    throw new Error(`the voices endpoint answered ${response.status}`);
  }
  const { voices } = Voices.parse(await response.json());
  const offered = OFFERED_VOICES.flatMap((id) => {
    const voice = voices.find(({ display_name }) => display_name === id);
    return voice
      ? [
          {
            id,
            gender: voice.gender,
            description: voice.description.replace(/(?<=\.)\s.*$/s, ''),
          },
        ]
      : [];
  });
  if (offered.length === 0) {
    throw new Error('the voices endpoint lists none of the offered voices');
  }
  return offered;
}
