import { checkGeminiKey, GEMINI_LANGUAGES, geminiPresetVoices } from './gemini-models';
import type { AiVoiceProvider, VoiceProviderId } from './provider';

export const aiVoiceProviders: Record<VoiceProviderId, AiVoiceProvider> = {
  gemini: {
    checkKey: checkGeminiKey,
    languages: GEMINI_LANGUAGES,
    presetVoices: geminiPresetVoices,
  },
};
