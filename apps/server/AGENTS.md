# apps/server

Rules local to the server. Repo-wide rules, the socket protocol and versioning live in the root `AGENTS.md`.

## Structure

- Hono + `@hono/zod-openapi`. `app.ts` builds the app without listening; `index.ts` owns the listener, runs migrations, then `serve()`.
- `defaultHook` is set on the root `OpenAPIHono`; a mounted sub-app that declares none inherits it.
- `src` is split by dependency direction:
  - `core/` — the domain. Must not import `hono`, `@hono/zod-openapi` or `socket.io`, nor reach into `http/` or `socket/`. May import `drizzle-orm`, `better-sqlite3`, `mediasoup`.
  - `http/` — every Hono-coupled module.
  - `socket/` — every Socket.IO-coupled module; `socket/lib/` plumbing, `socket/handlers/` per-feature events.
  - `lib/` — neither domain knowledge nor transport coupling (`log.ts`, `problem.ts`, `rate-limit.ts`, `semver.ts`).
  - `logging/` — subscribers that read the notification bus to write a log line. Consumers of `core/`, never a dependency of it, so they sit outside it; they stay free of the `db` and `notifications` singletons (importing either opens a file at module scope) and `index.ts` does the wiring.
  - `db/` — its own conventions (below).
- Boundary enforced by `core/boundary.test.ts`, a source scan that includes relative paths: `docs/solutions/architecture-patterns/guard-a-layer-boundary-with-a-self-testing-import-scan.md`.
- Nothing is injected into `core/`. Module singletons (`db`, `core/media`, `core/auth`) are reached by import. No handler registry maps event names to handlers as data.

## Database

- better-sqlite3 + Drizzle. `db/client.ts` holds `createDb(path)` and must stay free of import side effects; `db/index.ts` holds the `db` singleton and opens the file at module scope. `db/testing.ts` imports the factory, never the singleton.
- After changing `schema.ts`: `pnpm -F @hallspeak/server db:generate`, read the SQL, commit it. `drizzle-kit push` is rejected. There is no `db:migrate` script — `runMigrations(db)` runs at boot, so upgrading is "pull and restart".
- `db/migrations` is excluded from Biome (drizzle-kit rewrites its JSON without a trailing newline). Migration `0000` stays in history although `0001` dropped its `meta` table.
- `migrate.ts` resolves migrations against `import.meta.dirname` (they ship at `dist/migrations`); `DATA_DIR` resolves against the working directory, because the database is user data.
- The four pragmas in `createDb` are non-defaults. `foreign_keys` is per-connection and silently inert when unset, hence its test.
- `drizzle-zod` is deliberately absent. Row types come from `$inferSelect`/`$inferInsert`; API schemas are never derived from tables.
- Tables `events` and `channels`, both default disabled, no lifecycle column. A channel's `kind` is fixed at creation. Deleting a source channel clears it on the channels that used it, in the same transaction: AI text goes off, an AI voice channel stays and has no source. Channel lookups are split by audience: a guest lookup leaves hidden channels out, and a studio reaches its own channel through its speaker authorization. A new caller has to choose one. `pin` and `speaker_code` are regenerable natural keys, never primary keys. A channel `slug` is immutable and unique within its event (`channels_event_id_slug_unique`).
- The admin events list issues one `listChannels` per event — deliberate at this scale.

## HTTP

- `http/on-error.ts` is the one `onError`. Hono wraps a thrown non-Error in an `Error` and copies a thrown string into its message, so the handler passes the original to `toProblem`, which logs it by type only. An `HTTPException` below 500 (400 for malformed JSON, 415 for a `Content-Type` other than JSON) keeps its status as an `invalid_request` Problem and is not logged.
- 404 parity: disabled event, disabled channel, hidden channel and unknown PIN produce byte-identical responses (test in `http/routes/events.routes.test.ts`). The one exception is `403 channel_disabled` for the current code of a disabled AI voice channel in an enabled event. Channel lookup checks existence before the speaker code. Failed public lookups are rate limited per IP (burst 20, refill 1/s) with a smaller global budget, charged on 404 only.
- `http/spa.routes.ts` serves the production SPA: every Vite output is static except `index.html`, read once at boot. It requires the single `hallspeak:metadata` marker pair and replaces only the escaped title/description tags and an absolute `og:image` built from the request origin (forwarded scheme and host believed only from `TRUSTED_PROXY_IPS`). Exact event/channel URLs get indexed lookups and event/listener/speaker metadata; missing or disabled resources return the shell with 404, a stale non-empty speaker code with 403. A control link gets metadata of its own, and says so while its channel is disabled. The speaker code is compared, never rendered. Page lookups share the public rate-limit buckets. Rendered shells are `no-cache`; `/assets/*` stay immutable. A missing web build is normal in development; a present build with no usable index is fatal.

## Auth

- `core/auth/`: `password.ts` (scrypt, self-describing hashes, a dummy hash for unknown usernames, a semaphore bounding concurrent 32 MB derivations), `credentials.ts` (`admin.json`, atomic write, strict parse), `account.ts` (singleton from `startAuth()`), `sessions.ts`, `index.ts` facade.
- Credentials live only in `DATA_DIR/admin.json` — never SQLite, never a hand-edited config. Recovery is deleting that file and restarting. Read once at boot; a file that exists but does not parse is **fatal**, never "unconfigured" (that would reopen the account-claim window).
- `createAccount` takes its claim synchronously before hashing. `resetAuth()` exists for tests.
- Sessions are rows keyed on SHA-256 of the token, never the token. 30 days, renewed only within the last day, swept at boot and deleted when found expired.
- Cookie `__Host-hallspeak_session` (the prefix must appear at all three call sites in `http/session-cookie.ts`), httpOnly, `SameSite=Lax`, `Secure` unconditionally.
- Endpoints are `/auth/*`, outside `/admin`. `http/middleware/require-admin.middleware.ts` checks an account exists **before** checking the session. Refusals are a 401 `Problem`, never a redirect.
- Sign-in is throttled per address and never locked out: `createRateLimit` charges 401 and 409, with **no** shared global budget (against one account that is a lockout of the correct password). The semaphore bounds scrypt load instead.
- `clientIp` believes the rightmost `X-Forwarded-For` entry only from an address in `TRUSTED_PROXY_IPS`; unset means never.
- A signed-in admin changes the password at `POST /admin/password`, behind `requireAdmin`. A wrong current password is 403 `invalid_credentials`, never 401 (under `/admin` that signs the client out). It spends the sign-in per-address bucket (`passwordChangeRateLimit` charges 403). Success rotates sessions: delete all, issue the caller a fresh one. `verifyCredentials` refuses when the account was replaced during its derivation, so an in-flight sign-in cannot outlive the rotation. There is no reset surface: a forgotten password is still recovery by deleting `admin.json`.

## Presence, handover, reports, notifications

- `core/presence.ts` holds the broadcast claim in memory, never SQLite. It tracks every studio socket per channel. `isOnline` (an unclosed producer exists) lives elsewhere; the claim means broadcast rights.
- The claim is keyed on a **studio session** — an opaque id the studio page generates once — so a reconnect rebinds, a reload is a different studio, and a `release` from a replaced socket is a no-op in either order (`docs/solutions/conventions/state-keyed-on-a-studio-session-follows-its-reconnect.md`). Taken by `take` at go-live, moved only by `core/handover.ts` promotion; every transition publishes one `claim-changed`.
- The claim carries its on-air start; rebinds and moves inherit it (including a move after the holder's socket dropped), and only a release with nobody waiting resets it. It reaches the studio as `onAirMs` on the handover snapshot, never on `ChannelStatus`.
- `authorizeHandshake` makes the whole connection decision, **takes no claim**, registers the studio socket, rebinds a session that already holds the claim, and stays synchronous so the lookup and rebind cannot interleave. `presence.release` on disconnect is its other half. There is no `channel_busy` and no displaced socket.
- `core/handover.ts`: at most one pending request per channel; `TAKEOVER_AFTER_MS` 30 000; `GRANT_DEADLINE_MS` 10 000; injectable clock; one unref'd timer per channel; `handover-changed`/`handover-granted` notifications. Confirm, force, end and depart all reach one `grant` — permission to produce, not the claim. The claim moves at `complete`. A cancelled grant reaches media through `onGrantCancelled` (a registration point, to avoid an import cycle).
- Produce is authorised by the claim (`channel_taken` otherwise), taken before the handler's first `await` and released if produce fails. A granted produce runs beside the standing producer; the swap window closes when the last listener leaves the outgoing producer or at `SWAP_DEADLINE_MS`. A producer replaced by a swap closes silently.
- `core/reports.ts`: per-channel process-memory tally — five problem categories in a five-minute window, a positive `Audio sounds good now` tally in a 30-second window, a two-minute per-socket category cooldown, one unref'd timer per channel at the next expiry. An accepted problem opens a connection-scoped feedback episode; its positive follow-up clears that connection's active entries but keeps hidden timestamps until the cooldown passes. Confirmation, disconnect or a deliberate end closes the episode. Cooldown bounds a connection, not a person — accepted; do not key on address or a client identifier.
- `core/listener-history.ts`: per-channel process-memory series of coalesced listener counts, appended only on a change and pruned to the shared window plus the newest point before it. It belongs to the claim's `startedAt`, not to a producer, so a speaker reconnect, a handover and a take-over all continue one broadcast while a new `startedAt` resets it. Recorded in the `ListenerCountPublisher`'s `publish` wrapper, so every point is a change somebody could see. Forgotten beside `reports.forgetChannel` on a deliberate end and on revocation — **never on room close**, because a dead worker keeps the claim while clients renegotiate and forgetting there would redraw the hour behind it as a flat zero.
- Reports and listener counts are seeded on `claim-changed` to the socket that acquired or rebound the claim, not on connect; the connect handler re-seeds a studio that already holds it (a rebind publishes before Socket.IO can address the socket). The handover snapshot **is** sent unconditionally on connect. All report guards (membership, producer, cooldown) are server-side; a non-member gets the same `not_found` as an unknown slug.
- `core/notifications.ts` is a typed subscribe registry for events originating in `core/`; `socket/index.ts` is the only subscriber that reaches clients and the only place an eviction becomes a disconnect. `logging/`, the audio tap and the AI text streams subscribe too. `EvictionReason` is `worker_died` or `access_revoked` only. Revoking a channel evicts **every** studio socket on it.

## AI text (`core/ai-text`)

- `streams.ts` has one reconcile step: it reads the current state (key, setup, source producer and mute, on-air studios showing the panel) and opens or closes the difference. Whatever changes calls it; nothing else starts or stops a stream, so reconnects, handovers and admin edits may arrive in any order.
- A stream is keyed by source channel and target language and shared by every studio that wants it. The provider charges for open time, so it closes at once when nobody reads it, and `SOURCE_GRACE_MS` (10 s) after the source mutes or drops.
- `provider.ts` is the provider seam, `soniox.ts` and `soniox-models.ts` the only files that know Soniox. An adapter sorts failures into classes; the stream manager owns the retry timing. A failure only an admin can end is still retried every minute, which is how text returns without a visit.
- An exception escaping a WebSocket listener or a timer ends the process and with it all audio. Every such callback runs behind a guard that turns it into a failure of that one stream.
- `core/media/tap.ts` reads a channel's audio over a direct transport that belongs to no peer, so a tap is invisible to listener counts, swap windows and idle teardown. Opus is passed on in Ogg without decoding, and the gaps a silent microphone leaves are filled: `docs/solutions/integration-issues/fill-opus-dtx-gaps-before-streaming-speech-recognition.md`.
- The key lives in `DATA_DIR/ai.json` (atomic write, mode 0600), keyed by feature: Soniox for AI text, Gemini for AI voices. Unlike `admin.json`, a damaged file is logged and treated as no key: it must not stop a server that carries audio. No response returns the key, not even in part.

## AI voices (`core/ai-voice`)

- `voices.ts` reconciles like the AI text streams: one step reads the current state and applies the difference, and nothing else puts a voice on or off air. `voice.ts` is one voice on air, `state.ts` the pure mapping to what control pages and guests are told.
- The producer and the provider's session have separate lives. The producer exists for as long as the source is live; the session, which is paid for by time, only while somebody consumes the channel and `LINGER_MS` (20 s) after. Never open one without an audience, except to check a refused key, and that sends no sound.
- An operator's mute cuts at once and keeps the session for `MUTED_SESSION_MS` (10 min), because nothing is charged while no sound is sent and the voice is back without a start after a few songs. When the *source* stops, the voice finishes its sentence for up to `FINISH_MS`. The provider returns the last words only when silence follows them, so silence is sent.
- The provider ends a session after an hour. The next one is opened before that and takes over at a pause in the speech.
- `gemini.ts` and `gemini-models.ts` are the only files that know Gemini, behind `provider.ts`. A session counts as dead by the amount of sound that went unanswered, never by the clock, or a muted voice would look broken. The key travels in a header, never in a URL.
- The six preset voices are a selection kept in code and checked against Google's voices endpoint; the languages are a list in code, because Google has no endpoint for them.
- `opus.ts` is the only file that knows `libopus-wasm`, pinned exactly and loaded on first use, so a codec that does not load costs AI voices only. It decodes straight to 16 kHz and encodes straight from 24 kHz: no resampler.
- `openVoiceProducer` puts sound the server makes on a channel over a direct transport. Listening in from a control page is a consumer marked `listenIn`: it keeps the voice running and is left out of every listener count.
- A mute is stored in the database and outlives the broadcast and a restart. A new speaker code evicts the control pages and leaves the producer alone, unlike on an interpreted channel.
- `AI_VOICE_TEST_ENDPOINT` points the server at a stand-in for Gemini for the browser suite. It warns at boot when set, and stays out of `.env.example` and the operator guide.

## Socket implementation

- Socket.IO attaches at the `http.Server` and intercepts `/api/socket.io` before Hono — invisible from `app.ts`.
- Register handlers with `on(socket, 'event', fn)` from `socket/lib/on.ts`, never `socket.on`. There is no compile-time exhaustiveness: an unregistered client event surfaces at runtime as an `unknown_event` ack.
- Rooms are nested: selector listeners are in the event room; channel listeners are in both. Aggregates (`channel:status`) go to the event room, per-channel signalling to the channel room. Membership is re-established in the connect handler, because Socket.IO replays auth on reconnect.

## Media

- `core/media/`: `config.ts` (codecs, listen infos, ICE servers, candidate augmentation), `workers.ts`, `room.ts`, `peer.ts`, `registry.ts` (one room per event, creation slot, idle teardown), `announced-address.ts`, `reflexive-address.ts`, `index.ts` facade. Singleton started by `startMedia()`; `testing.ts` starts it on fake workers.
- One router per **event**, never per channel, so a language switch is a consumer swap. Nothing is piped between routers (one event is capped at one core; the pool is for crash isolation). A room is created only by a produce and torn down after a grace period once empty. A worker failing at boot is fatal; one dying later is not.
- Media state is never persisted; client recovery is described under "Media recovery" in the root `AGENTS.md`.
- `PUBLIC_ADDRESS` is announced verbatim and resolved to IPv4 at boot — fatally if unresolvable or answering only private/loopback — and re-resolved every minute. `augmentCandidates` offers a literal-addressed twin of every candidate with priority lifted clear of every hostname candidate. A polled change rebuilds nothing and evicts nobody; the next transport carries the new literal. `media:reset` has no `address_changed` reason. See `docs/solutions/integration-issues/announce-a-resolved-address-because-firefox-drops-hostname-ice-candidates.md` and `docs/solutions/integration-issues/derive-appended-ice-candidate-priorities-from-the-whole-list.md`.
- `reflexive-address.ts` is a boot-time STUN cross-check, never a source for the announced address. Fire-and-forget, skipped when the address is known unroutable, off unless `probeReflexiveAddress` is passed (only `index.ts` does; tests must never send a datagram). It re-probes on `AnnouncedAddress.onChange` and binds an ephemeral port, so only the address is compared.

## Environment

- `DATA_DIR` holds the user-data files, `hallspeak.db`, `admin.json` and `ai.json`; each filename lives with its owner.
- `TRUSTED_PROXY_IPS` — optional, comma-separated, unset by default. A listed proxy sending no forwarded header, and a forwarded header from an unlisted address (including while the list is empty), each warn once per process (the second once per observed address); both are otherwise silent.
- `LOG_LEVEL` — `error`, `warn`, `info`, `debug` or `trace`, defaulting to `info`. A Zod enum, so an unknown value refuses to boot rather than silently picking a level. `env.ts` keeps its own `console.error`: it fires before a parsed environment exists, and routing it through the logger would be an import cycle.
- `LOG_DIR` — where the rotated NDJSON copy is written, defaulting to `logs` under `DATA_DIR` (derived in the object-level `transform`, since a field cannot read a sibling). Unset takes that default; empty declines the file target. The directory is proved writable before the target is built, because a failing target takes its sibling down with it and stdout must survive an operator's bad path.
- `NO_COLOR` — any non-empty value prints stdout plain. Colour does not follow `isTTY`, because under Docker stdout is never a terminal.
- Media: `PUBLIC_ADDRESS` (required in production, no safe default), `MEDIA_LISTEN_IP`, `MEDIA_RTC_PORT_BASE` (worker *i* binds base + *i* on UDP and TCP), `MEDIA_MAX_WORKERS`, `MEDIA_ROOM_IDLE_GRACE_MS`, `MEDIA_STUN_URL` (public default; empty means off, parsed as a defaulted string trimmed to `undefined`). A network blocking both UDP and TCP to the RTC ports is not served.
- Operator-facing text (`.env.example`, the operator guide, boot logs, errors) says "public address", never "announced address" or "ICE candidate". Internally it stays `announcedIp`. The startup summary names both the configured and resolved address.

## Tests

- `testing/setup.ts`, a Vitest setup file, points `DATA_DIR` at a throwaway directory before a test file's imports run, so no import order can reach the real `./data`. Set `DATA_DIR` nowhere else in a test: `env.ts` reads it once, at import. `testing/setup.test.ts` guards this.
- A route test gets the API, database and auth handles from `createTestApi()`, which runs the migrations and starts auth and AI settings. It imports everything dynamically so a test can set another variable, such as `WEB_ROOT`, before calling it; such a test must not import anything that loads `env.ts` statically.

## Deployment

- `Dockerfile`, `.dockerignore`, `compose.yaml`, `.env.example`, `docker/entrypoint.sh` and `.github/workflows/server-release.yml` are the deployment artifact. The operator guide lives in `apps/website/src/content/docs/getting-started/` and is published at `https://hallspeak.app/getting-started/`.
- The image compiles once on `$BUILDPLATFORM` and installs only the tsdown externals per `$TARGETPLATFORM` from the manifest `scripts/emit-runtime-manifest.mjs` generates.
- The mediasoup worker is fetched explicitly against a pinned `MEDIASOUP_WORKER_KERNEL`; the build asserts exit status 41 (a prebuilt binary ran). See `docs/solutions/integration-issues/pin-mediasoups-prebuilt-worker-to-a-kernel-line-the-base-image-can-load.md`.
- The entrypoint owns `/data` and drops privileges with `setpriv` unless Compose's `user:` already did.
- RTC ports are published one-to-one; a remapped port breaks audio silently.
- Every operator setting lives in `.env.example` only. Uncommented lines are decisions (`PUBLIC_ADDRESS`, `TRUSTED_PROXY_IPS`, `HALLSPEAK_VERSION`, `HALLSPEAK_DATA_DIR`); defaults stay commented. `HALLSPEAK_*` variables are read by Compose, not the server. `compose.yaml` reads `.env` via `env_file` and interpolates `HALLSPEAK_VERSION` and `HALLSPEAK_DATA_DIR`; `PUBLIC_ADDRESS` is repeated under `environment:` only for its `:?` guard. No message text inside `${…}` interpolations. The operator guide carries no settings table: `.env.example` is the reference.
