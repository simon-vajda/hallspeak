export const AI_TEXT_PANEL_STORAGE_KEY = 'hallspeak-ai-text-panel';

/** On unless this browser remembers otherwise, so interpreters find the panel by themselves. */
export function readAiTextPanelOn(): boolean {
  try {
    return localStorage.getItem(AI_TEXT_PANEL_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function writeAiTextPanelOn(on: boolean): void {
  try {
    localStorage.setItem(AI_TEXT_PANEL_STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // Blocked storage: the choice lasts for this visit only.
  }
}
