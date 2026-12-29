import { expect, type Page } from '@playwright/test';

/** Longer than the gaps of about 1.5 seconds in Chromium's fake microphone. */
const WINDOW_MS = 2_500;
const RECEIVED_WITHIN_MS = 30_000;

const SOUND_DBFS = -40;
const SILENCE_DBFS = -60;

type Reading = { playing: boolean; peakDbfs: number };

/**
 * The loudest moment of one window of what the page is playing. The element is looked up
 * every time, because recovery attaches a new stream, and by its live track, because the
 * page also plays a silent file.
 */
function readSound(page: Page): Promise<Reading> {
  return page.evaluate(async (windowMs) => {
    const element = [...document.querySelectorAll('audio')].find(
      ({ srcObject }) =>
        srcObject instanceof MediaStream &&
        srcObject.getAudioTracks().some((track) => track.readyState === 'live'),
    );
    if (!element || element.paused || element.muted || element.volume === 0) {
      return { playing: false, peakDbfs: -120 };
    }

    const audio = new AudioContext();
    await audio.resume();
    const analyser = audio.createAnalyser();
    audio.createMediaStreamSource(element.srcObject as MediaStream).connect(analyser);
    const frame = new Float32Array(analyser.fftSize);
    let peak = 0;
    const end = performance.now() + windowMs;
    while (performance.now() < end) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      analyser.getFloatTimeDomainData(frame);
      const power = frame.reduce((sum, sample) => sum + sample * sample, 0) / frame.length;
      peak = Math.max(peak, Math.sqrt(power));
    }
    await audio.close();
    return { playing: true, peakDbfs: Math.max(20 * Math.log10(peak), -120) };
  }, WINDOW_MS);
}

export async function expectSound(page: Page): Promise<void> {
  await expect(async () => {
    const reading = await readSound(page);
    expect(reading.playing, 'the page plays a live track').toBe(true);
    expect(reading.peakDbfs, 'peak level in dBFS').toBeGreaterThan(SOUND_DBFS);
  }).toPass({ timeout: RECEIVED_WITHIN_MS });
}

export async function expectSilence(page: Page): Promise<void> {
  await expect(async () => {
    const reading = await readSound(page);
    expect(reading.playing, 'the page plays a live track').toBe(true);
    expect(reading.peakDbfs, 'peak level in dBFS').toBeLessThan(SILENCE_DBFS);
  }).toPass({ timeout: RECEIVED_WITHIN_MS });
}
