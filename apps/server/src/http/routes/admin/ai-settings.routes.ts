import * as routes from '@hallspeak/contract/routes';
import { OpenAPIHono } from '@hono/zod-openapi';
import {
  aiSettings,
  aiTextKey,
  aiVoiceKey,
  removeAiTextKey,
  removeAiVoiceKey,
  saveAiTextKey,
  saveAiVoiceKey,
} from '../../../core/ai-settings';
import { aiTextProviders } from '../../../core/ai-text/registry';
import { aiVoiceProviders } from '../../../core/ai-voice/registry';
import { logger } from '../../../lib/log';
import { defaultHook } from '../../default-hook';

const log = logger('ai-settings');

const NO_KEY = { code: 'no_key', message: 'No provider key is saved.' } as const;

export const adminAiSettingsRoutes = new OpenAPIHono({ defaultHook })
  .openapi(routes.adminGetAiSettings, (c) => c.json(aiSettings(), 200))

  .openapi(routes.adminSaveAiTextKey, (c) => {
    saveAiTextKey(c.req.valid('json'));
    return c.json(aiSettings(), 200);
  })

  .openapi(routes.adminRemoveAiTextKey, (c) => {
    removeAiTextKey();
    return c.json(aiSettings(), 200);
  })

  .openapi(routes.adminCheckAiTextKey, async (c) => {
    const key = aiTextKey();
    if (!key) {
      return c.json(NO_KEY, 409);
    }
    return c.json({ result: await aiTextProviders[key.provider].checkKey(key.apiKey) }, 200);
  })

  .openapi(routes.adminListAiTextLanguages, async (c) => {
    const key = aiTextKey();
    if (!key) {
      return c.json(NO_KEY, 409);
    }
    try {
      const languages = await aiTextProviders[key.provider].targetLanguages(key.apiKey);
      return c.json({ languages }, 200);
    } catch (cause) {
      log.warn({ err: cause, provider: key.provider }, 'could not list the target languages');
      return c.json(
        { code: 'provider_unavailable', message: 'The provider did not list its languages.' },
        502,
      );
    }
  })

  .openapi(routes.adminSaveAiVoiceKey, (c) => {
    saveAiVoiceKey(c.req.valid('json'));
    return c.json(aiSettings(), 200);
  })

  .openapi(routes.adminRemoveAiVoiceKey, (c) => {
    removeAiVoiceKey();
    return c.json(aiSettings(), 200);
  })

  .openapi(routes.adminCheckAiVoiceKey, async (c) => {
    const key = aiVoiceKey();
    if (!key) {
      return c.json(NO_KEY, 409);
    }
    return c.json({ result: await aiVoiceProviders[key.provider].checkKey(key.apiKey) }, 200);
  })

  .openapi(routes.adminListAiVoiceLanguages, (c) =>
    c.json({ languages: aiVoiceProviders[aiSettings().aiVoice.provider].languages }, 200),
  )

  .openapi(routes.adminListAiVoicePresets, async (c) => {
    const key = aiVoiceKey();
    if (!key) {
      return c.json(NO_KEY, 409);
    }
    try {
      const voices = await aiVoiceProviders[key.provider].presetVoices(key.apiKey);
      return c.json({ voices }, 200);
    } catch (cause) {
      log.warn({ err: cause, provider: key.provider }, 'could not list the preset voices');
      return c.json(
        { code: 'provider_unavailable', message: 'The provider did not list its voices.' },
        502,
      );
    }
  });
