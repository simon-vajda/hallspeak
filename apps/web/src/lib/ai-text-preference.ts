import { readStoredSwitch, writeStoredSwitch } from '@/lib/stored-switch';

export const AI_TEXT_PANEL_STORAGE_KEY = 'hallspeak-ai-text-panel';
export const AI_TEXT_ORIGINAL_STORAGE_KEY = 'hallspeak-ai-text-original';

/** On unless this browser remembers otherwise, so interpreters find the panel by themselves. */
export function readAiTextPanelOn(): boolean {
  return readStoredSwitch(AI_TEXT_PANEL_STORAGE_KEY) ?? true;
}

export function writeAiTextPanelOn(on: boolean): void {
  writeStoredSwitch(AI_TEXT_PANEL_STORAGE_KEY, on);
}

/** Off unless this browser remembers otherwise: the translation is what interpreters read. */
export function readAiTextOriginalShown(): boolean {
  return readStoredSwitch(AI_TEXT_ORIGINAL_STORAGE_KEY) ?? false;
}

export function writeAiTextOriginalShown(shown: boolean): void {
  writeStoredSwitch(AI_TEXT_ORIGINAL_STORAGE_KEY, shown);
}
