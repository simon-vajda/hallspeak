import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, vi } from 'vitest';

// env.ts reads DATA_DIR once, at import, and db/index.ts opens the database there. A setup
// file runs before the test file's own imports, so this is the one place early enough to keep
// every import order away from the developer's ./data.
const dataDir = mkdtempSync(join(tmpdir(), 'hallspeak-data-'));
process.env.DATA_DIR = dataDir;

afterAll(() => {
  rmSync(dataDir, { recursive: true, force: true });
});

// Production scrypt cost takes hundreds of milliseconds per hash on a CI runner, so any test
// signing in a dozen times races Vitest's timeout. Hashes are self-describing, so a cheap
// cost exercises the same code; password.test.ts checks the real cost explicitly.
vi.mock('../core/auth/password-cost', () => ({
  PASSWORD_COST: { n: 1024, r: 8, p: 1 },
}));
