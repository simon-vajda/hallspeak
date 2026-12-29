import { execFile } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const PACKAGE_ROOT = path.join(import.meta.dirname, '..');

export const BASE_URL = 'https://localhost:45443';

/** Loopback is the container's own address there, so audio needs one both sides can reach. */
function hostAddress(): string {
  const override = process.env.HALLSPEAK_E2E_ADDRESS;
  if (override) {
    return override;
  }
  const external = Object.values(networkInterfaces())
    .flatMap((addresses) => addresses ?? [])
    .find((address) => address.family === 'IPv4' && !address.internal);
  if (!external) {
    throw new Error('This machine has no IPv4 address. Set HALLSPEAK_E2E_ADDRESS to one.');
  }
  return external.address;
}

async function compose(...args: string[]): Promise<string> {
  const { stdout } = await run('docker', ['compose', ...args], {
    cwd: PACKAGE_ROOT,
    env: { ...process.env, HALLSPEAK_E2E_ADDRESS: hostAddress() },
    maxBuffer: 64 * 1024 * 1024,
  });
  return stdout;
}

/** Fails when a container exits or never becomes healthy, naming it. */
export async function startStack(): Promise<void> {
  await compose('up', '--detach', '--no-build', '--wait', '--wait-timeout', '60');
}

export async function removeStack(): Promise<void> {
  await compose('down', '--volumes', '--timeout', '5');
}

/** An orderly stop and start of the server alone, resolving once it is healthy again. */
export async function restartServer(): Promise<void> {
  await compose('restart', 'hallspeak');
  await startStack();
}

export function serverLog(): Promise<string> {
  return compose('logs', '--no-color', '--timestamps', 'hallspeak');
}
