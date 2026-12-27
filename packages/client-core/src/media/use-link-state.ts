import { useState } from 'react';
import {
  audioHasConnectedNext,
  type LinkState,
  type LinkStateInput,
  resolveLinkState,
} from './link-state';

/** Resolves the link while remembering whether audio has connected during this request for it. */
export function useLinkState(input: Omit<LinkStateInput, 'audioHasConnected'>): LinkState {
  const [audioHasConnected, setAudioHasConnected] = useState(false);
  const link = resolveLinkState({ ...input, audioHasConnected });
  const next = audioHasConnectedNext(audioHasConnected, input.mediaWanted, link);
  if (next !== audioHasConnected) {
    setAudioHasConnected(next);
  }
  return link;
}
