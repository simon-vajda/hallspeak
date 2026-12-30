import {
  type ListenActionState,
  playbackTitle,
  type VoiceFacts,
} from '@hallspeak/client-core/channel';

export interface NowPlaying {
  /** The channel, which is what a guest chose. */
  title: string;
  /** The event beneath it, which is where they are. */
  artist: string;
}

export interface SystemControls {
  /** Whether the session and, on Android, the foreground service should be held. */
  active: boolean;
  /** Null when no controls should be shown at all. */
  nowPlaying: NowPlaying | null;
  /**
   * What the controls report. Paused rather than absent while a consumer is being opened
   * or while the playback hold is running: withdrawing them at either moment would take
   * away the control a guest reaches for exactly then.
   */
  playing: boolean;
}

const WITHDRAWN: SystemControls = { active: false, nowPlaying: null, playing: false };

/**
 * What the platform's media controls should say, derived from state that already exists.
 * Kept pure and beside the hook so every state is covered without rendering anything.
 *
 * The session follows the guest's own request rather than the consumer, and spans both the
 * playback hold and a dropped link: Android refuses to start a foreground service from the
 * background, so anything that deactivates while the phone is in a pocket cannot start one
 * again. `playing` still follows the consumer, so an outage reports paused rather than
 * withdrawing the control a guest reaches for exactly then.
 *
 * A pause holds the session for the same reason and one more: the controls are what the
 * guest presses to resume, so withdrawing them turns Pause into Stop. The consumer is
 * already closed by then, so what is held costs a notification rather than a stream.
 */
export function systemControls(input: {
  /** The guest asked for audio and has not stopped — not that any is arriving. */
  listening: boolean;
  /** The guest stopped a channel that is still broadcasting, so Play can resume it. */
  paused: boolean;
  actionState: ListenActionState;
  /** A resumed consumer exists, not that the target was pressed. */
  isPlaying: boolean;
  channelName: string;
  kind?: VoiceFacts['kind'];
  eventName: string;
}): SystemControls {
  if (!input.listening && !input.paused) {
    return WITHDRAWN;
  }

  return {
    active: true,
    nowPlaying: {
      title: playbackTitle({ name: input.channelName, kind: input.kind }),
      artist: input.eventName,
    },
    // An AI voice that is silent for a moment keeps its consumer, so the control stays Pause.
    playing:
      (input.actionState === 'playing' || input.actionState === 'waiting') && input.isPlaying,
  };
}
