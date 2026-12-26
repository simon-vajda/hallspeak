import * as routes from '@hallspeak/contract/routes';
import { OpenAPIHono } from '@hono/zod-openapi';
import { aiTextProviders } from '../../../core/ai-text/registry';
import {
  aiTextKey,
  aiTextSettings,
  removeAiTextKey,
  saveAiTextKey,
} from '../../../core/ai-text/settings';
import { logger } from '../../../lib/log';
import { defaultHook } from '../../default-hook';

const log = logger('ai-text');

const NO_KEY = { code: 'no_key', message: 'No provider key is saved.' } as const;

const settings = () => ({ aiText: aiTextSettings() });

export const adminAiSettingsRoutes = new OpenAPIHono({ defaultHook })
  .openapi(routes.adminGetAiSettings, (c) => c.json(settings(), 200))

  .openapi(routes.adminSaveAiTextKey, (c) => {
    saveAiTextKey(c.req.valid('json'));
    return c.json(settings(), 200);
  })

  .openapi(routes.adminRemoveAiTextKey, (c) => {
    removeAiTextKey();
    return c.json(settings(), 200);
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
  });
