import { useCallback, useEffect, useRef, useState } from 'react';
import {
  changeWording,
  NO_WORDING,
  PRINT_WORDING_STORAGE_KEY,
  parseStoredWording,
  type StoredWording,
  serializeWording,
  type WordingChange,
} from './wording-storage';

const WRITE_DEBOUNCE_MS = 300;

// Storage access throws where cookies are blocked, and this runs in a useState initializer.
function readWording(): StoredWording {
  try {
    return parseStoredWording(localStorage.getItem(PRINT_WORDING_STORAGE_KEY));
  } catch {
    return NO_WORDING;
  }
}

// Applied to what storage holds now, so texts another tab changed meanwhile survive.
function writeChanges(changes: WordingChange[]) {
  try {
    const stored = parseStoredWording(localStorage.getItem(PRINT_WORDING_STORAGE_KEY));
    localStorage.setItem(
      PRINT_WORDING_STORAGE_KEY,
      serializeWording(changes.reduce(changeWording, stored)),
    );
  } catch {
    // Blocked storage: the wording lasts for this visit only.
  }
}

export function usePrintWording() {
  const [wording, setWording] = useState<StoredWording>(readWording);
  const pending = useRef<WordingChange[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    if (pending.current.length === 0) {
      return;
    }
    writeChanges(pending.current);
    pending.current = [];
  }, []);

  const change = useCallback(
    (next: WordingChange) => {
      setWording((previous) => changeWording(previous, next));
      pending.current.push(next);
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, WRITE_DEBOUNCE_MS);
    },
    [flush],
  );

  // `pagehide` because leaving the page runs no cleanup, and iOS Safari skips `beforeunload`.
  useEffect(() => {
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);

  return { wording, change };
}
