import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { allowToneMicrophone, installToneMicrophone } from './microphone';

const ACCOUNT = { username: 'admin', password: 'e2e-password-1' };
const EVENT = 'Sunday Service';
const CHANNEL = 'English';
export const AI_VOICE_CHANNEL = 'German';

export type Invitation = { pin: string; speakerLink: string };

/**
 * The page's broadcast badge. Its text alone is ambiguous: the studio also labels its clock
 * `On air`, and does so before the broadcast is.
 */
export function badge(page: Page): Locator {
  return page.getByRole('main').locator('[data-slot="badge"]');
}

async function openPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  return context.newPage();
}

export async function setUpServer(browser: Browser): Promise<Page> {
  return test.step('admin sets up the server and signs in', async () => {
    const page = await openPage(browser);
    await page.goto('/');
    await page.getByRole('button', { name: 'Create admin account' }).click();
    await page.getByLabel('Username').fill(ACCOUNT.username);
    await page.getByLabel('Password', { exact: true }).fill(ACCOUNT.password);
    await page.getByLabel('Confirm password').fill(ACCOUNT.password);
    await page.getByRole('button', { name: 'Finish setup' }).click();

    // Setup signs the admin in by itself, so the sign-in form needs a sign-out first.
    await page.getByRole('button', { name: ACCOUNT.username }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await page.getByLabel('Username').fill(ACCOUNT.username);
    await page.getByLabel('Password', { exact: true }).fill(ACCOUNT.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Events' })).toBeVisible();
    return page;
  });
}

export async function createChannel(page: Page): Promise<Invitation> {
  return test.step('admin creates an enabled event and channel', async () => {
    await page.getByRole('button', { name: 'New event' }).first().click();
    const eventForm = page.getByRole('dialog');
    await eventForm.getByLabel('Name').fill(EVENT);
    await eventForm.getByRole('switch', { name: 'Enable straight away' }).click();
    await eventForm.getByRole('button', { name: 'Create event' }).click();

    await page.getByRole('button', { name: 'Add channel' }).click();
    const channelForm = page.getByRole('dialog');
    await channelForm.getByLabel('Name').fill(CHANNEL);
    await channelForm.getByRole('switch', { name: 'Enable straight away' }).click();
    await channelForm.getByRole('button', { name: 'Add channel' }).click();

    const pin = await page.getByText(/^\d{3}\s\d{3}$/).innerText();
    return { pin: pin.replace(/\D/g, ''), speakerLink: await copySpeakerLink(page) };
  });
}

/** The admin page never shows the link, and only Chromium lets a test read the clipboard. */
async function copySpeakerLink(page: Page): Promise<string> {
  const copied = await page.evaluateHandle(() => {
    const writes: string[] = [];
    Clipboard.prototype.writeText = async (text) => {
      writes.push(text);
    };
    return writes;
  });
  await page.getByRole('button', { name: 'Copy speaker link' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  const [link] = await copied.jsonValue();
  if (!link) {
    throw new Error('The page reported a copied speaker link but wrote nothing.');
  }
  return link;
}

/** Expects the event page, whose first channel becomes the source, and returns to it. */
export async function addAiVoice(page: Page): Promise<void> {
  await test.step('admin saves a key and adds an AI voice', async () => {
    const event = page.url();
    await page.goto('/admin/ai-settings');
    const key = page.getByLabel('Gemini API key');
    await key.fill('e2e-key');
    await key.press('Enter');
    await expect(page.getByText('Gemini accepts this key')).toBeVisible();

    await page.goto(event);
    await page.getByRole('button', { name: 'Add channel' }).click();
    const form = page.getByRole('dialog');
    await form.getByText('AI voice', { exact: true }).click();
    await form.getByLabel('Name').fill(AI_VOICE_CHANNEL);
    await form.getByRole('combobox', { name: 'Source channel' }).click();
    await page.getByRole('option', { name: CHANNEL }).click();
    await form.getByRole('combobox', { name: 'Target language' }).click();
    await page.getByRole('option', { name: 'German', exact: true }).click();
    await form.getByRole('switch', { name: 'Enable straight away' }).click();
    await form.getByRole('button', { name: 'Add channel' }).click();
    await expect(form).toBeHidden();
  });
}

export async function goLive(browser: Browser, { speakerLink }: Invitation): Promise<Page> {
  return test.step('interpreter goes live', async () => {
    const page = await openPage(browser);
    const needsTone = browser.browserType().name() === 'webkit';
    if (needsTone) {
      await installToneMicrophone(page.context());
    }
    await page.goto(speakerLink);
    if (needsTone) {
      await allowToneMicrophone(page);
    }
    await page.getByRole('button', { name: 'Go live' }).click();
    await expect(badge(page)).toHaveText('On air');
    return page;
  });
}

export async function joinAndListen(
  browser: Browser,
  { pin }: Invitation,
  channel = CHANNEL,
): Promise<Page> {
  return test.step('guest joins with the PIN and listens', async () => {
    const page = await openPage(browser);
    await page.goto('/');
    await page.getByLabel('Event PIN').fill(pin);
    await page.getByRole('button', { name: 'Join event' }).click();
    await page.getByRole('link', { name: channel }).click();
    await page.getByRole('button', { name: 'Listen' }).click();
    return page;
  });
}
