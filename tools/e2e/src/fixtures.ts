import { test as base } from '@playwright/test';
import { removeStack, serverLog, startStack } from './stack';

/** Gives every attempt its own empty server, so a retry meets the setup wizard again. */
export const test = base.extend<{ stack: undefined }>({
  stack: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's dependencies from this pattern and rejects any other parameter
    async ({}, use, testInfo) => {
      // An interrupted run leaves its containers behind.
      await removeStack();
      let started = false;
      try {
        await startStack();
        started = true;
        await use(undefined);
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
