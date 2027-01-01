import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { app } from './app';
import { startAiSettings } from './core/ai-settings';
import { startAiText, stopAiText } from './core/ai-text';
import { startAiVoices, stopAiVoices } from './core/ai-voice';
import { credentialsPath, isConfigured, startAuth, sweepExpired } from './core/auth';
import { getChannelById } from './core/channels.service';
import { startMedia, stopMedia } from './core/media';
import { notifications } from './core/notifications';
import { closeDb, db } from './db';
import { runMigrations } from './db/migrate';
import { env } from './env';
import { flushLogs, logger } from './lib/log';
import { createChannelTimeline } from './logging/channel-timeline';
import { attachSocket } from './socket';
import { SERVER_VERSION } from './version';

const log = logger('boot');

// First thing the boot path logs: two release tracks and a version handshake make the
// version the first thing a pasted log has to answer.
log.info({ version: SERVER_VERSION }, 'Hallspeak server starting');

// Before serve(): the process either has a current schema or fails to start, so the
// operator's upgrade procedure stays "pull and restart".
runMigrations(db);

// Read once, and fatal on a damaged file: treating one as "unconfigured" would silently
// re-open the account-claim window after a disk glitch.
startAuth();
// Boot is the only scheduled sweep; later lookups delete expired rows where they find them.
sweepExpired(db);
log.info(
  { path: credentialsPath(), configured: isConfigured() },
  isConfigured()
    ? 'Admin account loaded'
    : 'No admin account yet — the setup wizard is open to whoever reaches it first',
);
startAiSettings(join(env.DATA_DIR, 'ai.json'));
if (env.AI_VOICE_TEST_ENDPOINT) {
  logger('ai-voice').warn(
    { endpoint: env.AI_VOICE_TEST_ENDPOINT },
    'AI_VOICE_TEST_ENDPOINT is set: AI voices go to a stand-in, never to the real provider',
  );
}
// Reaching the server directly over plain HTTP gives a working listener page, a studio
// that cannot open a microphone, and a sign-in that fails silently because the Secure
// cookie is discarded — with no error anywhere.
log.info('Serve this behind HTTPS: microphone capture and the admin session both require it.');
if (env.TRUSTED_PROXY_IPS.length === 0) {
  // Unset is the safe default — a forged header must never move a bucket — but behind a
  // reverse proxy it means every visitor shares the proxy's address, so one guesser can
  // spend the sign-in budget the administrator needs.
  logger('proxy').warn(
    'TRUSTED_PROXY_IPS is unset: if a reverse proxy fronts this server, every client shares ' +
      "one sign-in throttle bucket. Set it to the proxy's address.",
  );
}

// Also before serve(), and fatal for the same reason: a deployment that cannot start a
// worker cannot carry audio, and finding that out on the first Go live is worse than
// finding it out at boot. A worker dying *later* is deliberately not fatal — one crash
// must not silence every concurrent event.
await startMedia({
  net: {
    listenIp: env.MEDIA_LISTEN_IP,
    announcedIp: env.PUBLIC_ADDRESS,
    rtcPortBase: env.MEDIA_RTC_PORT_BASE,
    maxWorkers: env.MEDIA_MAX_WORKERS,
  },
  stunUrl: env.MEDIA_STUN_URL,
  graceMs: env.MEDIA_ROOM_IDLE_GRACE_MS,
  probeReflexiveAddress: true,
});

startAiText(db);
startAiVoices(db);

const server = serve({ fetch: app.fetch, hostname: env.HOST, port: env.PORT }, (info) => {
  log.info(
    { host: env.HOST, port: info.port, docs: `http://${env.HOST}:${info.port}/api/docs` },
    'Hallspeak API listening',
  );
});

// Must come after serve(): Socket.IO takes over the HTTP server's request listeners.
const io = attachSocket(server);

// A reader of the log is not a subscriber the domain answers to: this only observes what
// the bus already publishes, and lives outside core/ for that reason. The claim-change
// notification is the one that names no slug, so the channel row supplies it — the slug
// is immutable, so the answer cannot drift from the channel the line means.
notifications.subscribe(createChannelTimeline((channelId) => getChannelById(db, channelId)?.slug));

const SHUTDOWN_TIMEOUT_MS = 10_000;
let shuttingDown = false;

// The transports run on worker threads, which process.exit() does not wait for, so the
// last records of a shutdown — the ones an operator most wants — are exactly the ones an
// unflushed exit drops.
function exit(code: number): void {
  flushLogs(() => process.exit(code));
}

function shutdown(signal: NodeJS.Signals): void {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  log.info({ signal }, 'signal received, shutting down');

  const force = setTimeout(() => {
    // No flush here: a flush that never returns is the condition this timer exists for.
    log.error({ timeoutMs: SHUTDOWN_TIMEOUT_MS }, 'did not close in time, forcing exit');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  force.unref();

  // Before the media their streams read from: a stream left open is charged for.
  stopAiText();
  stopAiVoices();

  // Rooms and workers first: the worker subprocesses outlive this process if nothing
  // closes them, and there is no later point on this path that could.
  void stopMedia()
    .catch((cause) => {
      // A failed worker teardown must not strand the socket, HTTP and database close.
      log.error({ err: cause }, 'could not stop media');
    })
    .then(() => {
      // Before server.close(): open sockets are live connections on that server, and
      // server.close() waits for them. io.close() disconnects them first.
      io.close(() => {
        server.close((err) => {
          // io.close() already closed the HTTP server, so "not running" is the expected
          // path; reporting it would make every clean SIGTERM exit 1.
          if (err && !('code' in err && err.code === 'ERR_SERVER_NOT_RUNNING')) {
            log.error({ err }, 'error during shutdown');
            closeDb();
            exit(1);
            return;
          }
          closeDb();
          exit(0);
        });
      });
    });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
