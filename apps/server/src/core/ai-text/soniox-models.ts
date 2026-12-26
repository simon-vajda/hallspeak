import { z } from 'zod';
import type { KeyCheck } from './provider';

export const SONIOX_MODEL = 'stt-rt-v6';

const MODELS_URL = 'https://api.soniox.com/v1/models';
/** Below the browser's patience and far above the third of a second an answer takes. */
const TIMEOUT_MS = 8_000;

const Languages = z.array(z.object({ code: z.string() }));
const Models = z.object({ models: z.array(z.looseObject({ id: z.string() })) });
const RealTimeModel = z.object({
  languages: Languages,
  one_way_translation: z.string().nullish(),
  translation_targets: z.array(
    z.union([z.string(), z.looseObject({ target_language: z.string() })]),
  ),
});

function requestModels(apiKey: string): Promise<Response> {
  return fetch(MODELS_URL, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

export async function checkSonioxKey(apiKey: string): Promise<KeyCheck> {
  try {
    const { ok, status } = await requestModels(apiKey);
    if (ok) {
      return 'accepted';
    }
    return status === 401 || status === 403 ? 'rejected' : 'unchecked';
  } catch {
    return 'unchecked';
  }
}

/** A model that translates into everything it recognises lists no targets of its own. */
export async function sonioxTargetLanguages(apiKey: string): Promise<string[]> {
  const response = await requestModels(apiKey);
  if (!response.ok) {
    throw new Error(`the models endpoint answered ${response.status}`);
  }
  const { models } = Models.parse(await response.json());
  const model = RealTimeModel.parse(models.find((candidate) => candidate.id === SONIOX_MODEL));
  return model.one_way_translation === 'all_languages'
    ? model.languages.map((language) => language.code)
    : model.translation_targets.map((target) =>
        typeof target === 'string' ? target : target.target_language,
      );
}
