import { expect, type Page } from '@playwright/test';
import { test } from '../src/fixtures';
import { badge, createChannel, goLive, joinAndListen, setUpServer } from '../src/journey';
import { expectSound } from '../src/sound';
import { restartServer } from '../src/stack';

function loadedAt(page: Page): Promise<number> {
  return page.evaluate(() => performance.timeOrigin);
}

test('sound returns by itself after the server restarts', async ({ browser }) => {
  const admin = await setUpServer(browser);
  const invitation = await createChannel(admin);
  const interpreter = await goLive(browser, invitation);
  const guest = await joinAndListen(browser, invitation);
  await test.step('guest receives sound', () => expectSound(guest));
  const loads = [await loadedAt(interpreter), await loadedAt(guest)];

  await test.step('server restarts', restartServer);

  await test.step('guest receives sound again', () => expectSound(guest));
  await expect(badge(interpreter)).toHaveText('On air');
  expect([await loadedAt(interpreter), await loadedAt(guest)]).toEqual(loads);
});
