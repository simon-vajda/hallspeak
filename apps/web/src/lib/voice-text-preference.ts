import { readStoredSwitch, writeStoredSwitch } from '@/lib/stored-switch';

export const VOICE_TEXT_STORAGE_KEY = 'hallspeak-voice-text';

/** Room for the text beside the stage: the width at which the page turns into two columns. */
const WIDE = '(min-width: 64rem)';

/** Unless this browser remembers a choice, open where there is room for it. */
export function readVoiceTextShown(): boolean {
  return readStoredSwitch(VOICE_TEXT_STORAGE_KEY) ?? matchMedia(WIDE).matches;
}

export function writeVoiceTextShown(shown: boolean): void {
  writeStoredSwitch(VOICE_TEXT_STORAGE_KEY, shown);
}
