import { join } from 'node:path';

export type ApiRequest = (
  path: string,
  init?: RequestInit,
  env?: object,
) => Promise<Response> | Response;

/**
 * The API sub-app on the process-wide database and credential file, both inside the throwaway
 * DATA_DIR the setup file created for this test file. Every import below is dynamic so a test
 * can set another variable first: env.ts parses process.env once, at import.
 * One call per test file: a second returns the same singletons.
 */
export async function createTestApi() {
  const { env } = await import('../env');
  const { closeDb, db } = await import('../db');
  const { runMigrations } = await import('../db/migrate');
  runMigrations(db);
  const { createAccount, createSession, resetAuth, SESSION_TTL_MS, startAuth } = await import(
    '../core/auth'
  );
  startAuth();
  const { startAiSettings } = await import('../core/ai-text/settings');
  startAiSettings(join(env.DATA_DIR, 'ai.json'));
  const { apiRoutes } = await import('../http/routes');

  return {
    api: apiRoutes,
    db,
    /**
     * Creates the administrator and a session, and hands back a request function carrying
     * its cookie. Every admin route is behind `requireAdmin`, so a test that skips this
     * gets 401s rather than the handler it meant to exercise.
     */
    signInAsAdmin: async (): Promise<ApiRequest> => {
      await createAccount('admin', 'hunter2!');
      const cookie = `__Host-hallspeak_session=${createSession(db)}`;
      return (path, init, env) => {
        const headers = new Headers(init?.headers);
        headers.set('cookie', cookie);
        return apiRoutes.request(path, { ...init, headers }, env);
      };
    },
    /** `now` is injectable so a test can mint an already-expired session. */
    createSession: (now?: number): string => createSession(db, now),
    /** The in-process recovery: forget the account and delete its file. */
    resetAuth,
    SESSION_TTL_MS,
    cleanup: () => {
      resetAuth();
      closeDb();
    },
  };
}
