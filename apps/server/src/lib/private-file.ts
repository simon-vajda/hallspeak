import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * Written to a sibling temporary file and renamed over the target, so a NAS losing power
 * mid-write leaves the old file rather than a half-written one indistinguishable from
 * corruption. 0600 keeps a secret no more readable than the database beside it.
 */
export function writePrivateJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  renameSync(temp, path);
}
