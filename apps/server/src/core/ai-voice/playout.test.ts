import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FRAME_SAMPLES } from './opus';
import { isSilent, Playout } from './playout';

const PER_SECOND = 24_000;
const speech = (seconds: number, value = 5_000) =>
  new Int16Array(Math.round(seconds * PER_SECOND)).fill(value);
const silence = (seconds: number) => speech(seconds, 0);

let played: Int16Array[];
let audience: boolean;
let playout: Playout;

beforeEach(() => {
  vi.useFakeTimers();
  played = [];
  audience = true;
  playout = new Playout({ hasAudience: () => audience, play: (frame) => played.push(frame) });
});

afterEach(() => {
  playout.stop();
  vi.useRealTimers();
});

describe('Playout', () => {
  it('plays speech at the speed it was spoken, then silence', () => {
    playout.start();
    playout.push(speech(0.1));

    vi.advanceTimersByTime(200);

    expect(played.length).toBeGreaterThanOrEqual(10);
    expect(played.every((frame) => frame.length === FRAME_SAMPLES)).toBe(true);
    expect(played.filter((frame) => !isSilent(frame))).toHaveLength(5);
    expect(played.slice(5).every(isSilent)).toBe(true);
  });

  it('catches up after a late tick', () => {
    let clock = 0;
    playout.stop();
    playout = new Playout({
      hasAudience: () => true,
      play: (frame) => played.push(frame),
      now: () => clock,
    });
    playout.start();
    clock = 400;

    vi.advanceTimersByTime(20);

    expect(played.length).toBeGreaterThanOrEqual(20);
    expect(played.length).toBeLessThanOrEqual(21);
  });

  it('hands out nothing without an audience, and does not save it up either', () => {
    audience = false;
    playout.start();
    playout.push(speech(0.5));

    vi.advanceTimersByTime(400);
    expect(played).toEqual([]);
    audience = true;
    vi.advanceTimersByTime(400);

    expect(played.filter((frame) => !isSilent(frame)).length).toBeLessThanOrEqual(6);
  });

  it('keeps only the newest three seconds of speech that arrives far too late', () => {
    for (let second = 0; second < 40; second += 1) {
      playout.push(speech(1, 1_000 + second));
    }

    expect(playout.waitingMs).toBeLessThanOrEqual(10_000);
    playout.push(speech(40, 9_000));
    expect(playout.waitingMs).toBe(3_000);
    playout.start();
    vi.advanceTimersByTime(20);
    expect(played[0]?.[0]).toBe(9_000);
  });

  it('cuts at a pause when there is one', () => {
    const late = speech(12);
    late.fill(0, 9.5 * PER_SECOND, 9.6 * PER_SECOND);

    playout.push(late);

    expect(playout.waitingMs).toBe(2_500);
  });

  it('drops silent pieces while speech is waiting, so that a delay empties by itself', () => {
    playout.push(speech(0.25));
    playout.push(silence(0.25));
    expect(playout.waitingMs).toBe(500);

    playout.push(speech(0.25));
    playout.push(silence(0.25));
    playout.push(speech(0.25));

    expect(playout.waitingMs).toBe(750);
  });

  it('forgets what is waiting when told to', () => {
    playout.push(speech(2));
    playout.clear();

    expect(playout.waitingMs).toBe(0);
  });
});
