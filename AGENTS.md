# AGENTS.md

Guidance for coding agents working in this repository. This file holds what applies everywhere; each app and the browser suite has its own `AGENTS.md` for rules local to it, loaded when working there:

- `apps/server/AGENTS.md` — domain layers, persistence, auth, presence and handover, media, deployment.
- `apps/web/AGENTS.md` — routing, shadcn customisations, design scale, studio/guest/admin surfaces, browser audio.
- `apps/mobile/AGENTS.md` — Expo listener, native audio module, theme, sheets.
- `tools/e2e/AGENTS.md` — browser end-to-end suite: stack, simulated microphones, sound checks.

Keep these files current as decisions are made. A rule goes in the narrowest file that covers every place it applies. Rationale longer than a clause belongs in `docs/solutions`, linked from the rule.

## Product

Hallspeak is a self-hosted, open-source simultaneous-interpretation platform for live in-person events; low audio latency is the core requirement. It targets one modest server run by a church or educational institution, a handful of concurrent events, and tens to low hundreds of listeners. Prefer simple operation over scale; horizontal scaling, multi-tenancy, sharding and cloud-managed dependencies are out of scope.

There is one authenticated Admin. Events own Channels; an Event PIN grants listening, a per-Channel Speaker code grants broadcasting, or on an AI voice channel control of the voice. Speakers and listeners have no accounts: possession of the link or code is the entire authorization. Preserve that property and question features that appear to need listener identity. `CONCEPTS.md` is the authoritative domain vocabulary.

## Status

Implemented: workspace, contract, API, SQLite persistence, validated Socket.IO transport, authenticated admin, design-complete web screens, end-to-end mediasoup audio, and a working Expo listener (`apps/mobile`) with lock-screen media controls, built on EAS and submitted to TestFlight and Play's closed track when a mobile release is published. Two interpreters sharing a channel swap through a negotiated handover, not a takeover. A channel can instead be an AI voice, which translates another channel through Gemini and has a control page in place of a studio. The event page prints a poster, a sign and cards as PDFs made in the browser.

Not built: the **mobile speaker studio** — the next mobile work. Deferred with reasons: moving `apps/mobile/src/media/{transport,device,diagnostics}.ts` into `packages/client-core` (wait for a second mediasoup shell to shape the seam); an app-drawn output device list (neither platform offers one); replacing the web silent-WAV carrier; app icon, splash and store metadata; releasing to the App Store or Play production, which stays a manual step in each store console.

Deferred from the rename to Hallspeak: standing up `open.hallspeak.app` with its `apple-app-site-association` and `assetlinks.json`, without which a store build falls back to the scheme rather than the universal link, and DNS and certificates for `hallspeak.app`. A repository rename neither renames nor retires its GHCR package, and `ghcr-cleanup.yml` passes no explicit package name, so the package published under the previous name keeps every tag it has and is covered by nothing — delete it by hand once the first post-rename build has pushed. The store metadata already listed above inherits the new name. The image assets carry no letterform tied to either name, so they need no redraw.

Non-blocking follow-ups: automated `/data` backup and a pre-flight "someone is waiting" signal. That signal needs channel-room membership and a new concept — do not relax the meaning of `Listening`, because a guest waiting on an offline Channel allocates nothing server-side.

Settings storage: mobile appearance is device-local (see mobile file); the wording of venue prints and whether the AI text panel, its original text and the words of an AI voice are shown are browser-local (see web file); provider keys are server-wide in `DATA_DIR/ai.json` (see server file); an event's AI text context and a channel's kind, Hidden, AI text setup, AI voice setup and the operator's mute of an AI voice are columns. Record further decisions here.

## Layout

- `packages/contract` — hand-written Zod schemas and `createRoute()` definitions, consumed as TypeScript source (never built).
- `packages/client-core` — platform-free client logic both apps consume as source.
- `tools/openapi-codegen` — holds `typescript@5.9.3` for OpenAPI codegen only.
- `tools/e2e` — Playwright suite that checks live audio through the built Docker image in Chromium, Firefox and WebKit.
- `apps/server` — Hono + `@hono/zod-openapi`, Socket.IO, SQLite/Drizzle, mediasoup.
- `apps/web` — Vite 8 + React 19 SPA, TanStack Router.
- `apps/mobile` — Expo SDK 57 + React Native 0.86 listener.
- `apps/website` — the `hallspeak.app` Astro site. The homepage is a custom page (`src/pages/index.astro`, `src/layouts/HomeLayout.astro`, `src/components/home`) styled only from the tokens in `src/styles/home.css`: every homepage length comes from a token there (spacing on a 4px step plus one 2px half-step; fluid values are `clamp()`s between tokens). Literal lengths are limited to 1px/2px borders, media-query breakpoints and image `sizes` hints, which cannot read custom properties. The operator guide and privacy policy are Starlight pages themed by `src/styles/theme.css`. Both share Starlight's `starlight-theme` storage key, so a theme choice carries across. No `typecheck` script (`@astrojs/check` would make TypeScript 5 reachable); Astro transpiles its one `.ts` file, `content.config.ts`, without type-checking it. `astro build`, with its link validator, is its check. Deployed to GitHub Pages by `.github/workflows/website.yml`.
- `docs/solutions` — solutions to past problems, filed by category with YAML frontmatter (`module`, `tags`, `problem_type`); read the entries covering an area before working in it.

## Commands

- `pnpm dev` — contract gen watcher, server on 3000 (`tsx watch`), Vite on 5173 proxying `/api`, the website on 4321. Does **not** start Metro: run `pnpm -F @hallspeak/mobile start`.
- `pnpm gen` — regenerate `packages/contract/openapi.json` and `src/generated/api.d.ts`. Run after any schema or route change; CI fails on drift.
- `pnpm typecheck` — runs `pnpm gen` first, so a clean `git status` afterwards *is* the drift check.
- `pnpm check` / `pnpm check:fix` — Biome, plus `version:check`.
- `pnpm test` — Vitest in server, web, contract and client-core, plus `jest-expo` in mobile. `pnpm -r` silently skips a package without a matching script.
- `pnpm e2e:image`, then `pnpm e2e` — the browser suite against a locally built image. Needs Docker; not part of `pnpm test`. Every pull request runs it as `Browser E2E`.
- `pnpm build` — contract gen, web build, server build (`tsdown` + `scripts/copy-migrations.mjs`), web `dist` copied into `apps/server/dist/public`.

## Toolchain

- Node 26 LTS (`.nvmrc`, `engines.node`). Stay on LTS: mediasoup is a native addon.
- Every real package pins `typescript@7.0.2`. TypeScript 5 must stay unreachable as a binary from any package that compiles source; `pnpm why -r typescript` is the check. See `docs/solutions/architecture-patterns/isolate-a-legacy-compiler-behind-a-codegen-tool-package.md`.
- No `tsconfig.json` may declare `baseUrl` (removed in TypeScript 7); `paths` alone resolves.
- A broken declaration in `@hono/zod-openapi` (1.5.2 shipped one) turns every schema type into `any` without an error under `skipLibCheck`. `packages/contract/src/schemas/inference.test-d.ts` fails the typecheck when that happens: keep it, and do not take a version that breaks it.
- `pnpm-workspace.yaml` `allowBuilds`: `better-sqlite3` is `false` (do not `pnpm approve-builds` it — `docs/solutions/integration-issues/decline-the-inferred-native-build-for-better-sqlite3.md`); `mediasoup` is `true` because its postinstall downloads the prebuilt worker.
- Vitest tests import `describe`/`it`/`expect` explicitly; never enable `globals` (it would break `packages/contract`'s `"types": []`). `*.test-d.ts` files are type assertions checked by `pnpm typecheck`.

## Shared packages

**`packages/contract`**
- Every export points at TypeScript source; consumers compile it. Never add a build step.
- `src/socket` is behind `./socket` and is **not** re-exported from the root barrel, which pulls in Hono via `./openapi`. Browser and mobile clients import subpaths only. `./schemas` also pulls in Hono.
- `./patterns` holds the bare regexes (`PIN_PATTERN`, `SLUG_PATTERN`, `SEMVER_PATTERN`) and the password rules (`PASSWORD_MIN_LENGTH`, `PASSWORD_NUMBER_PATTERN`, plus the request-size ceiling `PASSWORD_MAX_LENGTH`, which is not a checklist line).
- `./page-titles` keeps public browser titles identical between server-rendered HTML and SPA navigation.
- Imports neither `socket.io` nor mediasoup. Its tsconfig sets `"types": []` with no DOM: a `node:` or DOM import in `src` must fail to compile.
- `scripts/gen.ts` reads `apps/server/package.json` for `info.version`; no file under `src` may do that.
- Route paths are declared without `/api`; the prefix lives in the document's `servers` entry and the server mount.

**`packages/client-core`**
- Consumed as source like the contract, with subpath exports (`./socket`, `./channel`, `./media`, `./server`, `./query-retry`, `./qr`).
- Boundary is **no platform**: no DOM library, React Native, `expo-*`, mediasoup-client, or bare `window`/`document`/`navigator`/`localStorage`. Enforced by `test/boundary.test.ts`, which lives under its own tsconfig (`"types": ["node"]`), so `typecheck` is two invocations.
- React is a **peer** dependency. `react` and `@types/react` must stay at one version across web and mobile, or Metro resolves a second React and the first hook throws invalid-hook-call. `dependenciesMeta.injected` is rejected: it is a build step.
- Mobile runs the React Compiler and web does not, so hooks here are auto-memoized on one platform only. Accepted.
- `./qr` owns the QR look for both apps: `drawQr` returns one `evenodd` path in module units (styled eyes and modules) plus the centred logo gap, raising error correction to `H` when a logo is asked for. Each app only renders it and fits the logo mark into `logo`. Check a new style or a larger gap with a real decoder (ZXing), not jsQR, which fails dot modules that phones read.
- Platform-coupled media code (mediasoup shells, capture, audio-session hooks) stays in the app that owns it.

## Socket protocol

Applies to the server and both clients.

- Endpoint `path: '/api/socket.io'` on the default namespace — a path, not a namespace, so one proxy rule covers API and socket.
- Validation is asymmetric: the server parses everything from a client; the client trusts the server. Version drift is handled once, at the handshake.
- Client sets `ackTimeout: 10_000` and must **never** set `retries` (replay; signalling is not idempotent). Server `HANDLER_TIMEOUT_MS` is 8s, below the client deadline.
- Handshake: `{ clientVersion, pin, speakerCode?, studioSession? }`; `speakerCode` and `studioSession` are required together. `clientType` defaults to `web`.
- Handover: four acked client verbs (`handover:request`, `handover:cancel`, `handover:confirm`, `handover:take-over`) with a **strictly empty** payload, and one server `handover:state` snapshot built per studio socket (`holder`, `role`, `pending`, `remainingMs`, `canTakeOver`). `canTakeOver` is the server's answer; never re-derive it from a client clock. See `docs/solutions/conventions/an-identifier-returned-to-a-client-is-not-a-capability.md`.
- `ChannelStatus` and the `channel:join` ack carry `producerId` and, during a swap, `incomingProducerId`, so a listener follows a replacement as one status rather than a close then an open.
- Reports: `channel:report` (client, acked) and `channel:reports` (server). The tally is addressed to the claim holder only, like `channel:listeners`.
- Listener history: `channel:listener-history` (server) carries `{ slug, points: [{ count, ageMs }] }`, oldest first, to the claim holder only. It is a snapshot, never a delta — sent once when a studio gains or rebinds the claim, and extended from `channel:listeners` after that. `LISTENER_HISTORY_WINDOW_MS` in `packages/contract` is the one window both sides prune to.
- Studio settings: `studio:settings` (server) tells every studio on a channel whether it is Hidden and which AI text it has, on connect and on every change. Neither fact ever appears in a public HTTP response.
- AI text: `ai-text:panel` (client, acked, strict `{ on }`) says whether the studio shows its panel; it is sent on going on air, on every reconnect and on each switch, because the server forgets it with the socket. `ai-text:status` and `ai-text:text` (server) go to the claim holder only. A text message appends the newly final words and replaces the tail that may still change; a new `stream` number starts a new line.
- AI voice channels: a control page connects with the handshake of a studio but is none — it holds no claim, and every verb of a studio is refused to it. `voice:state` (server) carries the whole state of the voice to every control page, `voice:text` its words, and `voice:mute` (client, acked) works from any of them. `channel:listeners`, its history and `channel:reports` go to every control page rather than to a claim holder.
- Guests learn an AI voice's `kind` from HTTP and an optional `voice: 'starting' | 'interrupted' | null` from `channel:status` and the join ack: never the cause, and never that nobody is listening. A page shows `starting` only to a guest who asked for audio, because it would otherwise announce the first listener. A missing `kind` means interpreted, which is how older apps and servers keep working: extend these messages, never change what a field means.
- Durations on the wire (`remainingMs`, `ageMs`, `onAirMs`) are anchored at receipt.

## Media recovery

Applies to the server and both clients.

- Media state is process memory: a reconnect and a server restart are indistinguishable, and every socket `connect` discards held identifiers and renegotiates from capabilities.
- A transport stuck `new`, `connecting` or `disconnected` for five seconds recovers on a ladder: first an ICE restart on the same transport, then full rebuilds, giving up after four. A direction that has never reached `connected` waits `ICE_FIRST_GATHER_DELAY_MS` instead; that fact and the attempt count live on the session per direction, so a rebuild neither shortens the deadline nor restarts the ladder. `failed` skips the restart and rebuilds immediately. A socket connect supersedes any attempt in flight.
- A rebuild calls `media:close-transport` first: the server permits one transport per direction per socket.
- Rebuilt transports inherit a Chromium page's stale network view; only a reload recovers. At the first five-second snapshot a receive transport whose literal local and offered candidate families don't overlap, with no candidate pairs, exposes the listener's `Reconnect` reload while recovery continues. Hostname or unknown-family candidates never justify that diagnosis. See `docs/solutions/integration-issues/recover-a-chromium-listener-whose-page-cannot-see-the-new-network.md`.
- A speaker re-produces after reconnect with the same `paused` value it had at drop time; recovery never forces a speaker muted or unmuted. A rebuilt send transport does the same without a reconnect: the producer that went with the old one is recorded as a drop and restarted with the current mute state.

## Cross-cutting product rules

- **Listening** means a guest holding an open, locally unpaused consumer on the channel's producer — not a page being open. Counts appear only on the speaker studio and admin event detail; **no guest surface carries a count**.
- **No copy may claim anybody is hearing audio unless a producer exists.** Web enforces it in `broadcastState`, `listenActionState`, `statusNote`; mobile in `channel-copy.ts`, `report-rows.ts`, `server-check.ts`. All carry tests enumerating their strings against a forbidden-claim list — keep them when editing. No guest surface may state how long a channel has been on air.
- An unknown reading is not a negative one: withhold rather than relabel (`docs/solutions/conventions/an-unknown-reading-is-not-a-negative-one.md`).
- No guest surface names an interpreter on an AI voice channel, and every one marks it as an AI voice. The shared words are in `packages/client-core/src/channel/ai-voice.ts`.
- A disabled event, a disabled channel, a hidden channel and a nonexistent PIN are indistinguishable to guests. The one exception answers the current control code of a disabled AI voice channel (`docs/solutions/conventions/identical-404s-for-disabled-and-nonexistent-resources.md`).
- AI text is an aid for the interpreter and no guest surface carries it. A failure of AI text or of an AI voice never touches the audio of another channel, and the words of either are neither stored nor logged at any level.
- A slot whose content toggles holds its size in every state, so a state change is a data change, not a re-layout.
- Listener broadcast badge reads `On air · muted` for a muted producer on web and mobile (shared `badgeLabel`); the studio's mute control and the report self-check keep `Muted`.
- Guest channel screens share one full-width `Report a problem` pill (`MessageCircleWarning`) at the thumb line, shown per `hasRequestedAudio` of reconciled intent, including startup and the temporary hold.
- **Server logging is levelled, and the default level is a budget.** A record sits at `info` or above only if it answers a check in `docs/solutions/operations/diagnosing-live-audio-from-a-user-report.md` or places a failure on its capacity ladder. Connection and transport narration is `debug`; anything naming a listener — a forwarded address, a remote candidate address — is `trace`, which is also written to disk for the retention window. `LOG_LEVEL` defaults to `info`. Cost at the default is flat per event: no `info` record per listener, so listener volume appears only as the count at each on-air and off-air boundary and the peak between them. Short transport identifiers are `debug` or lower. No record at any level, server or client, carries a PIN, speaker code, session identifier, password or provider key — passed as fields, those are redacted structurally; interpolated into a message they are not, which is why values are fields and messages are short static strings. The runbook and this rule are written against each other; neither drifts alone.
- Every server line goes through `apps/server/src/lib/log.ts`, which stamps a self-emitted ISO-8601 timestamp and a subsystem prefix; the clients write through `apps/web/src/lib/log.ts` and `apps/mobile/src/log.ts`, whose informational and warning writers compile out of a production build while the error writer does not. Biome's `noConsole` forbids a bare call anywhere else outside tests and build scripts.
- Listener rings on web and mobile settle over 280ms when the interpreter mutes (visual only; playback and badge update immediately); stop listening and Reduce Motion hide them at once.

## Versioning

- Two release tracks: `apps/server/package.json` owns server + bundled web; `apps/mobile/package.json` owns mobile (and Expo's version via `app.config.ts`; `app.json` must not mirror it). Every other manifest stays private at `0.0.0`.
- `pnpm version:server [X.Y.Z]` / `pnpm version:mobile [X.Y.Z]` bump without committing, tagging or publishing. Tags are `server-vX.Y.Z` / `mobile-vX.Y.Z`.
- A release is a bump PR; the successful `main` build drafts it and publishing the draft on GitHub creates the tag and promotes the image. Never push a tag or push to `main`.
- Draft notes come from `scripts/release-notes.mjs`, which keeps the PRs that touched the track's `TRACKS` paths; the `release-notes` skill summarizes a draft before it is published.
- Publishing a mobile draft runs `mobile-release.yml`, which spends one iOS and one Android EAS build and submits them to TestFlight and Play's closed track; dispatching it rebuilds an already-published mobile tag. No other event starts an EAS build.
- Web handshake must equal the server version exactly. Mobile must meet `MIN_MOBILE_VERSION` (`apps/server/src/version.ts`); raise it whenever an older client would be left broken rather than merely behind.
- `MIN_SERVER_VERSION` (policy) and `SERVER_CAPABILITIES` (feature selection) in `packages/client-core/src/server/compatibility.ts` stay separate constants even while equal.
- A handshake with no `clientType` gets the legacy `client_too_old`; remove that and the default once no bundle predating server 0.4.0 can be open.
- Full contract: `docs/versioning.md` and the `release` skill — keep both current with each other.

## Working in this repo

- After opening a pull request, request a CodeRabbit review once: `gh pr comment <number> --body '@coderabbitai review'`. For a draft, wait until it is marked ready. CodeRabbit does not start reviews by itself on open-source repositories with fewer than 10 stars; drop this rule once it does.
- `docs/` is local-only scratch (plans, design handoffs, `docs/superpowers`) and gitignored on purpose; never stage it or "fix" its absence. Tracked exceptions: `docs/solutions`, `docs/versioning.md`. `.claude/skills` is tracked; `.claude/settings.local.json` is not.
- Source comments must not depend on gitignored plan, requirement, decision, brainstorm or design identifiers. State the rationale self-contained or link tracked documentation.
- Directories name the role; filenames name the entity plus a role suffix (`.service.ts`, `.mapper.ts`, `.routes.ts`, `.middleware.ts`, `.handlers.ts`). A stem already unique and role-descriptive takes none. Tests are colocated as `<module>.test.ts`. File a module by what it is, not by where its only consumer lives.
- Helper-only test suites on web and mobile: never render a component; keep screen logic in a pure module beside the screen.
