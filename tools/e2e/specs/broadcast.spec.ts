import { expect } from '@playwright/test';
import { test } from '../src/fixtures';
import { badge, createChannel, goLive, joinAndListen, setUpServer } from '../src/journey';
import { expectSilence, expectSound } from '../src/sound';

test('a guest hears the interpreter until the broadcast ends', async ({ browser }) => {
  const admin = await setUpServer(browser);
  const invitation = await createChannel(admin);
  const interpreter = await goLive(browser, invitation);
  const guest = await joinAndListen(browser, invitation);

  await test.step('guest receives sound', () => expectSound(guest));

  await test.step('muting silences the guest', async () => {
    await interpreter.getByRole('button', { name: 'Mute', exact: true }).click();
    await expect(badge(guest)).toHaveText('On air · muted');
    await expectSilence(guest);
  });

  await test.step('unmuting brings the sound back', async () => {
    await interpreter.getByRole('button', { name: 'Muted', exact: true }).click();
    await expect(badge(guest)).toHaveText('On air');
    await expectSound(guest);
  });

  await test.step('ending the broadcast takes the channel off air', async () => {
    await interpreter.getByRole('button', { name: 'End broadcast' }).click();
    await interpreter
      .getByRole('alertdialog')
      .getByRole('button', { name: 'End broadcast' })
      .click();
    await expect(badge(guest)).toHaveText('Offline');
  });
});
