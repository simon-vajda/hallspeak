export const VOICE_TEXT_STORAGE_KEY = 'hallspeak-voice-text';

/** Room for the text beside the stage: the width at which the page turns into two columns. */
const WIDE = '(min-width: 64rem)';

/** Unless this browser remembers a choice, open where there is room for it. */
export function readVoiceTextShown(): boolean {
  let held: string | null = null;
  try {
    held = localStorage.getItem(VOICE_TEXT_STORAGE_KEY);
  } catch {
    // Blocked storage: the width decides.
  }
  return held === null ? matchMedia(WIDE).matches : held === 'on';
}

export function writeVoiceTextShown(shown: boolean): void {
  try {
    localStorage.setItem(VOICE_TEXT_STORAGE_KEY, shown ? 'on' : 'off');
  } catch {
    // Blocked storage: the choice is not remembered.
  }
}
