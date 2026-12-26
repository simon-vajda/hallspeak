import type { AiTextStatus } from '@hallspeak/contract/socket';
import type { StreamFailure } from './provider';

/** One studio that is on air with its panel on, and the channel its text is made from. */
export interface Viewer {
  socketId: string;
  eventId: number;
  channelId: number;
  sourceId: number;
  language: string;
  /** `closed` is a source the admin disabled, which will not come back by itself. */
  source: 'live' | 'muted' | 'off' | 'closed';
}

export interface WantedStream {
  eventId: number;
  sourceId: number;
  language: string;
  /** False during a mute or a dropped connection: a stream may wait, but none is opened. */
  transmitting: boolean;
}

/** Studios that need the same source in the same language share a stream. */
export function streamKey(viewer: { sourceId: number; language: string }): string {
  return `${viewer.sourceId}:${viewer.language}`;
}

/** Every stream that has a reason to exist. One that is missing here closes at once. */
export function wantedStreams(viewers: Viewer[], hasKey: boolean): Map<string, WantedStream> {
  const wanted = new Map<string, WantedStream>();
  for (const viewer of viewers) {
    if (hasKey && viewer.source !== 'closed') {
      const { eventId, sourceId, language } = viewer;
      const transmitting = viewer.source === 'live';
      wanted.set(streamKey(viewer), { eventId, sourceId, language, transmitting });
    }
  }
  return wanted;
}

export type StreamPhase = 'starting' | 'translating' | StreamFailure;

const REASONS = {
  key_rejected: 'key_rejected',
  no_credit: 'no_credit',
  refused: 'not_answering',
  session_limit: 'not_answering',
  temporary: 'not_answering',
} as const satisfies Record<StreamFailure, string>;

/**
 * The source comes first: while it carries nothing, a problem with the provider is not what
 * the interpreter is waiting for.
 */
export function viewerStatus(
  viewer: Viewer,
  hasKey: boolean,
  phase: StreamPhase | undefined,
): AiTextStatus {
  if (viewer.source === 'off' || viewer.source === 'closed') {
    return { state: 'waiting' };
  }
  if (viewer.source === 'muted') {
    return { state: 'source_muted' };
  }
  if (!hasKey) {
    return { state: 'unavailable', reason: 'no_key' };
  }
  if (phase === undefined || phase === 'starting' || phase === 'translating') {
    return { state: phase ?? 'starting' };
  }
  return { state: 'unavailable', reason: REASONS[phase] };
}
