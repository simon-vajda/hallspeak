import { execFileSync } from 'node:child_process';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

function git(...args: string[]): string {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      env: { ...process.env, TZ: 'UTC' },
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

/**
 * The build context can be a checkout or an image build with no repository in it, so the
 * commit is taken from GIT_COMMIT when one is supplied and read from git otherwise. An
 * empty string is a valid answer: the footer prints the version alone.
 */
function gitCommit(): string {
  return process.env.GIT_COMMIT?.trim().slice(0, 7) || git('rev-parse', '--short=7', 'HEAD');
}

/**
 * The dev server always runs unreleased code, so it reads the date from git. A build cannot
 * tell whether it will be released, so it is a development build only when given a date.
 */
function devBuildDate(command: 'build' | 'serve'): string {
  const supplied = process.env.DEV_BUILD_DATE?.trim() ?? '';
  if (supplied || command === 'build') {
    return supplied;
  }
  return git('log', '-1', '--format=%cd', '--date=format-local:%Y%m%d');
}

export default defineConfig(({ command }) => ({
  define: {
    __GIT_COMMIT__: JSON.stringify(gitCommit()),
    __DEV_BUILD_DATE__: JSON.stringify(devBuildDate(command)),
  },
  plugins: [
    // Required by TanStack: the router plugin MUST come before @vitejs/plugin-react.
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    tailwindcss(),
  ],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
  server: {
    port: 5173,
    // One rule covers the API and the socket: the socket is mounted at a path under /api
    // rather than at a namespace of its own.
    proxy: { '/api': { target: 'http://localhost:3000', ws: true } },
  },
}));
