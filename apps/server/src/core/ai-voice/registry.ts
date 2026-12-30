import { checkGeminiKey, GEMINI_LANGUAGES, GEMINI_VOICES } from './gemini-models';
import type { AiVoiceProvider, VoiceProviderId } from './provider';

export const aiVoiceProviders: Record<VoiceProviderId, AiVoiceProvider> = {
  gemini: {
    checkKey: checkGeminiKey,
    options: { languages: GEMINI_LANGUAGES, voices: GEMINI_VOICES },
  },
};
