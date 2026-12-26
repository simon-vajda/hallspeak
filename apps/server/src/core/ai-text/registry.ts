import type { AiTextProvider, AiTextProviderId } from './provider';
import { openSonioxStream } from './soniox';
import { checkSonioxKey, sonioxTargetLanguages } from './soniox-models';

export const aiTextProviders: Record<AiTextProviderId, AiTextProvider> = {
  soniox: {
    checkKey: checkSonioxKey,
    targetLanguages: sonioxTargetLanguages,
    openStream: openSonioxStream,
  },
};
