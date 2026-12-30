import { defineConfig } from '@playwright/test';
import { FAKE_MICROPHONE } from './src/microphone';
import { BASE_URL } from './src/stack';

export default defineConfig({
  testDir: 'specs',
  // Every test owns the one set of ports, and real-time audio must not compete for the CPU.
  workers: 1,
  retries: 1,
  timeout: 120_000,
  // Ends a hanging run before the CI job's own limit, which would discard the report.
  globalTimeout: process.env.CI ? 30 * 60_000 : 0,
  expect: { timeout: 20_000 },
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI
    ? [['list', { printSteps: true }], ['html', { open: 'never' }], ['github']]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    ignoreHTTPSErrors: true,
    // Without one, a control that never enables ends the test without naming it.
    actionTimeout: 20_000,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', ...FAKE_MICROPHONE.chromium } },
    { name: 'firefox', use: { browserName: 'firefox', ...FAKE_MICROPHONE.firefox } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
});
