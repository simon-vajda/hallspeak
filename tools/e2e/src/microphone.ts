import path from 'node:path';
import {
  type BrowserContext,
  expect,
  type Page,
  type PlaywrightTestOptions,
  type PlaywrightWorkerOptions,
} from '@playwright/test';

type LaunchUse = Partial<PlaywrightTestOptions & PlaywrightWorkerOptions>;

/**
 * The engines that ship a fake microphone. It runs through the app's real capture path.
 *
 * Chromium plays a looped 440 Hz tone, not its default beep. The beep comes once a second and
 * the studio samples the level every 200 ms before it allows going live, so an unlucky phase
 * misses every beep.
 */
export const FAKE_MICROPHONE = {
  chromium: {
    launchOptions: {
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        `--use-file-for-fake-audio-capture=${path.join(import.meta.dirname, 'tone.wav')}`,
      ],
    },
  },
  firefox: {
    launchOptions: {
      firefoxUserPrefs: {
        'media.navigator.streams.fake': true,
        'media.navigator.permission.disabled': true,
      },
    },
  },
} satisfies Record<string, LaunchUse>;

/**
 * Playwright's WebKit refuses capture, so the page gets a generated tone in its place. The
 * device list has to name it too, because the studio will not go live without a device.
 *
 * It opens on the next press, as if answering a permission prompt. WebKit starts an
 * AudioContext only inside a gesture unless the page is really capturing, and Playwright's
 * own calls sometimes count as one, so opening it at once works only when the timing is lucky.
 */
export async function installToneMicrophone(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const device = {
      deviceId: 'tone',
      groupId: 'tone',
      kind: 'audioinput' as const,
      label: 'Test tone',
      toJSON: () => ({}),
    };
    // On the prototype: WebKit may collect the `navigator.mediaDevices` object and hand the
    // page a new one without the replacements.
    MediaDevices.prototype.enumerateDevices = async () => [device];
    MediaDevices.prototype.getUserMedia = () =>
      new Promise((resolve) => {
        const open = () => {
          const audio = new AudioContext();
          const oscillator = audio.createOscillator();
          const gain = audio.createGain();
          const output = audio.createMediaStreamDestination();
          gain.gain.value = 0.2;
          oscillator.connect(gain).connect(output);
          oscillator.start();
          resolve(output.stream);
        };
        window.addEventListener('pointerdown', open, { once: true });
      });
  });
}

export async function allowToneMicrophone(page: Page): Promise<void> {
  await expect(page.getByText('Opening the microphone…')).toBeVisible();
  await page.getByRole('heading', { level: 1 }).click();
}
