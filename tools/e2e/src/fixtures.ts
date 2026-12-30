import { test as base } from '@playwright/test';
import { removeStack, serverLog, startStack } from './stack';

/** Gives every attempt its own empty server, so a retry meets the setup wizard again. */
export const test = base.extend<{ stack: undefined }>({
  stack: [
    async ({ browser }, use, testInfo) => {
      // An interrupted run leaves its containers behind.
      await removeStack();
      let started = false;
      try {
        await startStack();
        started = true;
        await use(undefined);
        // The browser outlives the test, and so would its pages and their audio.
        await Promise.all(browser.contexts().map((context) => context.close()));
      } finally {
        if (!started || testInfo.status !== testInfo.expectedStatus) {
          await testInfo.attach('server.log', {
            body: await serverLog(),
            contentType: 'text/plain',
          });
        }
        await removeStack();
      }
    },
    { auto: true, timeout: 120_000 },
  ],
});
