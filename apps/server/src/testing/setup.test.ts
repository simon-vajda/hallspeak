import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { credentialsPath } from '../core/auth/credentials';
import { closeDb, db } from '../db';
import { env } from '../env';

// Static imports on purpose: they load env.ts before any code in this file runs, the order
// that would reach the developer's ./data without the setup file.
describe('test data directory', () => {
  afterAll(closeDb);

  it('opens the database singleton in a throwaway directory', () => {
    expect(dirname(dirname(realpathSync(db.$client.name)))).toBe(realpathSync(tmpdir()));
    expect(dirname(db.$client.name)).toBe(env.DATA_DIR);
  });

  it('resolves the credential file in the same directory', () => {
    expect(dirname(credentialsPath())).toBe(env.DATA_DIR);
  });
});
