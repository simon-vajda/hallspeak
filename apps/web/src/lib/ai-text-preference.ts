export const AI_TEXT_PANEL_STORAGE_KEY = 'hallspeak-ai-text-panel';
export const AI_TEXT_ORIGINAL_STORAGE_KEY = 'hallspeak-ai-text-original';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, on: boolean): void {
  try {
    localStorage.setItem(key, on ? 'on' : 'off');
  } catch {
    // Blocked storage: the choice is not remembered.
  }
}

/** On unless this browser remembers otherwise, so interpreters find the panel by themselves. */
export function readAiTextPanelOn(): boolean {
  return read(AI_TEXT_PANEL_STORAGE_KEY) !== 'off';
}

export function writeAiTextPanelOn(on: boolean): void {
  write(AI_TEXT_PANEL_STORAGE_KEY, on);
}

/** Off unless this browser remembers otherwise: the translation is what interpreters read. */
export function readAiTextOriginalShown(): boolean {
  return read(AI_TEXT_ORIGINAL_STORAGE_KEY) === 'on';
}

export function writeAiTextOriginalShown(shown: boolean): void {
  write(AI_TEXT_ORIGINAL_STORAGE_KEY, shown);
}
