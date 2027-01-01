/** Null when nothing usable is remembered, or the browser blocks its storage. */
export function readStoredSwitch(key: string): boolean | null {
  try {
    const held = localStorage.getItem(key);
    return held === 'on' ? true : held === 'off' ? false : null;
  } catch {
    return null;
  }
}

export function writeStoredSwitch(key: string, on: boolean): void {
  try {
    localStorage.setItem(key, on ? 'on' : 'off');
  } catch {
    // Blocked storage: the choice is not remembered.
  }
}
