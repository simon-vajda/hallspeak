import { expect } from '@playwright/test';
import { FakeGemini } from '../src/fake-gemini';
import { test as base } from '../src/fixtures';
import {
  AI_VOICE_CHANNEL,
  addAiVoice,
  badge,
  createChannel,
  goLive,
  joinAndListen,
  setUpServer,
} from '../src/journey';
import { expectSound } from '../src/sound';

const test = base.extend<{ gemini: FakeGemini }>({
  gemini: async ({ stack: _ }, use) => {
    const gemini = await FakeGemini.start();
    await use(gemini);
    await gemini.stop();
  },
});

test('a guest hears an AI voice, and again after it was interrupted', async ({
  browser,
  gemini,
}) => {
  const admin = await setUpServer(browser);
  const invitation = await createChannel(admin);
  await addAiVoice(admin);
  await goLive(browser, invitation);
  const sourceGuest = await joinAndListen(browser, invitation);
  const guest = await joinAndListen(browser, invitation, AI_VOICE_CHANNEL);
  await test.step('guest receives sound', () => expectSound(guest));

  await test.step('losing Gemini interrupts the voice, not its source', async () => {
    gemini.takeDown();
    await expect(badge(guest)).toHaveText(['Voice interrupted', 'AI voice']);
    await expectSound(sourceGuest);
  });

  await test.step('sound returns without a press', async () => {
    gemini.bringBack();
    await expect(badge(guest)).toHaveText(['On air', 'AI voice']);
    await expectSound(guest);
  });
});
