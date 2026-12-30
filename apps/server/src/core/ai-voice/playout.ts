import { FRAME_SAMPLES, VOICE_RATE } from './opus';

const FRAME_MS = 20;
/** Timers fire a little early or late, and a frame sent slightly early does no harm. */
const TICK_SLACK_MS = 5;
/** A process that stood still for longer than this does not send the lost time in one burst. */
const MAX_CATCH_UP_MS = 1_000;

/** More than this waiting means the voice has fallen behind, so its silent pieces are dropped. */
const BEHIND_SAMPLES = 0.75 * VOICE_RATE;
/** Speech this late is skipped rather than played: it is cut down to the newest part. */
const LIMIT_SAMPLES = 10 * VOICE_RATE;
const KEPT_SAMPLES = 3 * VOICE_RATE;
/** How far into the newest part a pause is looked for, so that the cut falls between words. */
const PAUSE_SEARCH_SAMPLES = VOICE_RATE;

/** Below this level, on the 16-bit scale, there is no speech. */
const SILENCE_LEVEL = 120;

/** Root mean square, on the 16-bit scale. */
export function levelOf(sound: Int16Array): number {
  let sum = 0;
  for (const sample of sound) {
    sum += sample * sample;
  }
  return Math.sqrt(sum / Math.max(1, sound.length));
}

export function isSilent(sound: Int16Array): boolean {
  return levelOf(sound) <= SILENCE_LEVEL;
}

export interface PlayoutOptions {
  /** Without an audience time still passes, but no frame is handed out. */
  hasAudience: () => boolean;
  /** Receives 20 ms at a time, silence included. */
  play: (frame: Int16Array) => void;
  now?: () => number;
}

/**
 * Speech arrives from the provider in uneven pieces and has to leave at the pace of a clock.
 * The provider returns sound without a break, silence included, so a delay would last for the
 * rest of the broadcast unless silent pieces were dropped to catch up.
 */
export class Playout {
  private pieces: Int16Array[] = [];
  private timer: NodeJS.Timeout | null = null;
  private readonly now: () => number;

  constructor(private readonly options: PlayoutOptions) {
    this.now = options.now ?? (() => performance.now());
  }

  get waitingMs(): number {
    return (this.waiting / VOICE_RATE) * 1_000;
  }

  push(sound: Int16Array): void {
    this.pieces.push(sound);
    while (this.waiting > BEHIND_SAMPLES) {
      const silent = this.pieces.findIndex(isSilent);
      if (silent === -1) {
        break;
      }
      this.pieces.splice(silent, 1);
    }
    if (this.waiting > LIMIT_SAMPLES) {
      this.pieces = [newestPart(this.pieces)];
    }
  }

  clear(): void {
    this.pieces = [];
  }

  start(): void {
    if (this.timer) {
      return;
    }
    let due = this.now() + FRAME_MS;
    this.timer = setInterval(() => {
      const at = this.now();
      due = Math.max(due, at - MAX_CATCH_UP_MS);
      while (this.timer && due <= at + TICK_SLACK_MS) {
        due += FRAME_MS;
        const frame = this.take();
        if (this.options.hasAudience()) {
          this.options.play(frame);
        }
      }
    }, FRAME_MS);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private get waiting(): number {
    return this.pieces.reduce((sum, piece) => sum + piece.length, 0);
  }

  private take(): Int16Array {
    const frame = new Int16Array(FRAME_SAMPLES);
    let filled = 0;
    for (let piece = this.pieces[0]; piece && filled < FRAME_SAMPLES; piece = this.pieces[0]) {
      const part = piece.subarray(0, FRAME_SAMPLES - filled);
      frame.set(part, filled);
      filled += part.length;
      if (part.length === piece.length) {
        this.pieces.shift();
      } else {
        this.pieces[0] = piece.subarray(part.length);
      }
    }
    return frame;
  }
}

function newestPart(pieces: Int16Array[]): Int16Array {
  const all = new Int16Array(pieces.reduce((sum, piece) => sum + piece.length, 0));
  let end = 0;
  for (const piece of pieces) {
    all.set(piece, end);
    end += piece.length;
  }
  const newest = all.subarray(all.length - KEPT_SAMPLES);
  for (let from = 0; from < PAUSE_SEARCH_SAMPLES; from += FRAME_SAMPLES) {
    if (isSilent(newest.subarray(from, from + FRAME_SAMPLES))) {
      return newest.slice(from);
    }
  }
  return newest.slice();
}
