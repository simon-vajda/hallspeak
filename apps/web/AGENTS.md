# apps/web

Rules local to the web app. Repo-wide rules, the socket protocol, media recovery and versioning live in the root `AGENTS.md`.

## Structure

- Vite 8 + React 19 SPA, TanStack Router with file-based routing: a file under `src/routes/` is a route. Nest routes as directories (`routes/admin/_shell/events/$id.tsx`); a directory's layout is its `route.tsx`. `routeTree.gen.ts` is generated, committed and excluded from Biome.
- `tsconfig.json` must not declare `baseUrl`.
- `src/api` is web-only (same-origin base path, credentials); mobile shares its shape, not the module.
- `src/lib/socket.ts` exports `connectSocket(auth)`, not a singleton: the handshake carries the event PIN. `useSocket` has three callers: `EventSessionProvider` (one guest socket per event), `SpeakerChannel` and `VoiceChannel` (each its own).
- `routes/admin/route.tsx` is the session guard alone. Header, width limit and version footer are the pathless `routes/admin/_shell.tsx`; an admin page goes under `_shell/` unless it fills the window, as the print editor does.
- Components are filed by flow: `components/guest`, `speaker`, `voice`, `admin`, `auth`, `print`. Anything used by more than one flow lives at `components/` root (`logo-lockup.tsx`, `PlayTarget`, `LevelMeter`, `LiveDot`, `LiveBadge`, `AppHeader`, `ConnectionLine`, `ConfirmDialog`, `MICRO_LABEL`, `Pin`, `ResponsiveSurface`, `EventShareCard`, `ShareEventDialog`, `CopyButton`, `ThemeMenuItem`, `AiVoiceChip`, `AiTextBox`, and the panels the studio and the control page share). The second flow needing a component moves it to root rather than importing across. None of it is a `packages/client-core` candidate. `print` is the admin flow's own subfolder, so it and `admin` import from each other.
- One non-trivial product component per `.tsx` file (screens, stateful forms, mutation owners, reusable views), even with one importer. Small private render helpers and small compound families may stay together. No feature barrel files.
- Tests are pure-helper only: `vitest.config.ts` sets the `@` alias and nothing else, no jsdom, not reusing `vite.config.ts`. A test that needs rendering is a reason to reconsider the test. The one exception is `src/lib/print/pdf-engine.contract.test.ts`, which renders PDFs in Node because it guards a library's undocumented output.

## shadcn (`src/components/ui`)

- Add or update with `pnpm dlx shadcn@latest add <name>` from `apps/web`, then `pnpm check:fix`. When `add` offers to overwrite `button.tsx` as a dependency (e.g. `sheet`), decline.
- `biome.json` disables six lint rules for this directory only; do not hand-fix generated files.
- **A default every call site overrides is a bug** — push the product value into the primitive. See `docs/solutions/conventions/customising-generated-shadcn-components.md` and `docs/solutions/conventions/a-primitive-default-every-call-site-overrides.md`.
- Every customisation must be listed here, because a later `add` silently drops it:
  - `button.tsx`: `pill` size (`h-12 rounded-full px-6 text-base font-semibold`); action sizes `action`, `action-sm`, `icon-action`; `destructive-solid` variant (confirming half of a destructive dialog; `destructive` is the row-action tint). Shadcn's own `text-[0.8rem]` on `sm` stays.
  - `switch.tsx`: checks to `foreground`; `tone` prop opts into `primary`; `lg` size (46×27, 21px thumb, padding and checked offset written out).
  - `input.tsx`: `shape` variant defaulting to `pill`.
  - `textarea.tsx`: `rounded-md bg-secondary px-4 leading-normal` instead of the outlined `rounded-lg` box.
  - `dialog.tsx`: `DialogContent` defaults to `rounded-lg p-panel`, no gap; `DialogTitle` to `text-title`; `DialogDescription` to `text-note`.
  - `badge.tsx`: `size` variant holding the chip geometry.
  - `select.tsx` trigger and `slider.tsx` thumb: `cursor-pointer`.
  - `sonner.tsx`: `useTheme` from `@/components/theme-provider`, not `next-themes`.
  - `dropdown-menu.tsx`: panel `p-2` around `rounded-sm` rows (12px + 8px padding nests inside the 20px `rounded-lg` panel), rows `min-h-touch lg:min-h-action px-3 gap-2.5`, separator `-mx-2 my-2`; imports `cn` from `@/lib/utils`; the CLI generated `from "cn"` and added an unrelated `cn` npm package — revert that dependency if it reappears.
  - `chart.tsx`: imports `cn` from `@/lib/utils` (the CLI generated `from "cn"` and added the unrelated `cn` npm package again — revert that dependency if it reappears). It brings `recharts`; the generic `--chart-1..5` palette is unused, a `ChartConfig` names a role token instead. `biome.json` turns `noDangerouslySetInnerHtml` off for this directory because `ChartStyle` emits its colour variables as a `<style>` tag.
  - `skeleton.tsx`: `motion-reduce:animate-none`, so every skeleton holds still under reduced motion; imports `cn` from `@/lib/utils` (the CLI generated `from "cn"` and added the unrelated `cn` npm package — revert that dependency if it reappears).
  - `card.tsx` has no importers; `label.tsx` backs `field.tsx`.
  - The `rounded-[min(var(--radius-md),Npx)]` clamps on button `xs`/`sm` and the small select trigger are shadcn's own; leave them.
- Prefer call-site classes for one-off styling.

## Design scale

Procedure for a new value: `docs/solutions/conventions/design-values-onto-the-scale.md`.

- Off-scale values go on the Tailwind scale, not into arbitrary utilities (26px is `6.5`, 18px `4.5`, 1120px `280`).
- Named spacing in `index.css`: `--spacing-gutter` (26px screen gutter, `px-10` from `lg`), `--spacing-shell` (content cap), `--spacing-header` (62px sticky header incl. border), `--spacing-panel` (22px), `--spacing-action-x` (17px), `--spacing-action` (38px), `--spacing-touch` (44px).
- Type ramp, fifteen `--text-*` entries each carrying weight, line-height and any fixed tracking: `screen`/`screen-lg`, `hero`/`hero-lg`, `stat`/`stat-lg`, `pin`/`pin-lg`, `title`, `subtitle`, `section`, `body-lg`, `label`, `meta`, `note`. Body is `text-sm`; 16/18/20px are `text-base`/`lg`/`xl`. No `text-[…]` anywhere in `src` except shadcn's `text-[0.8rem]`. A new size joins the ramp or reuses a step; near-duplicates collapse.
- Radius: `rounded-lg` (20px) panel, `rounded-md` (16px) PIN slot, `rounded-xl` (28px) sheet. `level-meter.tsx`'s `rounded-[1px]` is the one literal.
- Animations `--animate-pulse-live`, `--animate-ring`, `--animate-ring-delayed` hold a resting frame under `prefers-reduced-motion`. Where canvas and handoff prose disagree on an animation, the canvas wins.
- Arbitrary values remain right for one-off grid templates.

## Colour

- Colours are `--color-*` tokens referenced by role, never a hex at a call site and never a role borrowed to mean something else.
- `primary` is what can be pressed; `live` is audio moving. `--live-on-muted` is live colour as type on `live-muted` or `secondary`, never on a `live` fill.
- `warn` has four tokens (`--warn`, `--warn-on-muted`, `--warn-muted`, `--warn-border`): a row wash and a figure, never a solid fill or dot. No `--warn-foreground`.
- `--number-muted` is the wash behind a number in the AI text. `foreground` and `muted-foreground` both keep 4.5:1 on it; check both before changing it.
- Deviations from the handoff: dark `--destructive-muted`/`--destructive-border` are rebuilt on the dark destructive hue; dark `--accent` is lifted to the `border` step.
- **Hover** moves toward `foreground` by a fixed mix, never by lowering opacity: `hover:overlay` on a control with a resting fill, `hover:overlay-strong` without one (both paint a background image), `hover:bg-primary-hover` on a solid primary fill. Opacity hovers (`hover:bg-muted/50`) are the bug this replaces — in dark mode `muted`, `secondary`, `card` and `popover` are one value.
- **Focus**: filled controls take a ring; bare text links and full-row link targets take a 2px outline; offset 2 everywhere.
- **Touch targets**: a control in a cluster of siblings is 44px below `lg`, 38px from `lg` — the action sizes do this. A control alone in its row does not bump; named exceptions are the admin nav links and the guest back button.

## Shared chrome

- Every guest and studio screen shares one `AppHeader`: sticky, 62px, brand lockup and theme toggle over a bottom border. The header itself prints no event name or PIN; they appear only inside the share dialog.
- A header given `share` (`{ pin, eventName }`) — the event page, channel listener page and both studio screens — shows a `QrCode` button beside the theme toggle from `lg`, and below `lg` one `EllipsisVertical` menu holding `Share event` and the theme item. Both open one `ShareEventDialog` (`EventShareCard` led by the event name with the PIN as a muted line beneath, QR drawn from `@hallspeak/client-core/qr`, Copy link, PNG download painted onto a canvas from the same path). The shared link is always `listenerEventUrl` — the event, never a channel or a speaker code. Headers with no loaded event (not found, guest messages, skeleton, displaced) pass no `share`. The admin `PinCard` composes the same card without a name, so the PIN stays the headline there. The channel listener page replaces the lockup with a back link (chevron plus event name truncated at 230px, 320px from `lg`). No channel strip or phone PIN line.
- Phone user agents alone see the app notice: a first-visit dialog, then an `About the app` chip; either answer is stored under `hallspeak-app-notice`, and the chip slot stays reserved while the dialog is open. `Listen in the app` links to `https://open.hallspeak.app/?url=` with the absolute channel URL encoded once.
- `lib/phone-browser.ts`: `isPhoneBrowser` (excludes tablets; app notice) and `isHandheldBrowser` (includes iPadOS via touch count; wake-lock chip).
- Public route components call `useDocumentTitle` with the contract's formatters; leaving resets the tab to `Hallspeak`.

## Guest listener

- `routes/events/$pin/route.tsx` mounts `EventSessionProvider`, which owns the guest's socket, media session and sent reports until the guest leaves the event. Pages read them through context and never call `useSocket` or `useMedia`.
- A guest page calls `useEnterEventSession` once its own request has succeeded. That confirms the PIN, which opens the socket, and replaces a connection that ended for good or whose media recovery gave up. The provider never fetches: a mistyped PIN would count twice against the rate limit.
- A truthy `speaker_code` in the URL keeps the guest connection closed, because the layout route also wraps the studio.
- `ListenerRoom` stops its channel on unmount: the media session outlives the page, so leaving closes the consumer no other way. A stop withdraws a consume still being negotiated, and the next play on that channel waits for it to settle (`createConsumerRequests` in `packages/client-core`, shared with mobile).
- Playing a channel is `lib/media/use-channel-audio.ts`, shared with listening in on the control page. What it takes as `wanted` is the page's own decision.
- On an AI voice channel the target can be pressed while the voice is interrupted, and `waiting` (spinner, `Stop waiting`) stands for a request that has no sound yet. It is pressable, unlike `holding`.
- Mute changes reach only guests inside the channel, so a held status goes stale after leaving. A page reads liveness and mute through `lib/guest-channel-status.ts`, never straight from `channelStatuses`.
- Guest screens have no audio settings or output/volume readout; playback uses system output and the element's default volume.
- The listener target is disabled until a producer exists. It uses `PlayTarget`'s 180px icon-only presentation (54px glyph, accessible label); speakers keep visible labels.
- An unexpected close during active playback keeps only a 30-second deadline-backed hold; deliberate end, expiry or link loss clears it at once.
- `ConnectionLine` renders the one status for combined Socket.IO and mediasoup health (`LinkState`). Socket lifecycle: a retryable disconnect shows `Connection lost`, `reconnect_attempt` advances to `Reconnecting…`, `connect` clears. A `connect_error` is retryable only while `socket.active`; a handshake refusal and `io server disconnect` are terminal. No public connection toast.
- `LinkState` kind `idle` (connected socket, `mediaWanted` false) renders empty; `isLinkUp` counts it as up, and listener broadcast copy gates on `isLinkUp`, not on the line's vocabulary. `connecting` and `reconnecting` carry `usable`, which `isLinkUp` reads: an audio leg being opened or rebuilt under a connected socket is up although no audio is connected, because listeners open their replacement consumer only while the link is up; a leg in trouble is down. `isAudioConnected` is the stricter question. `useLinkState` remembers whether audio has connected since this screen last asked for it, and that decides between `Connecting…` and `Reconnecting…`; the socket's own `hasConnected` decides only while no audio is wanted. The line reserves `min-h-12` in every state.
- The nine-bar waveform is real, graded from WebRTC stats by `@hallspeak/client-core/media` (`packages/client-core/src/media/stats.ts`).
- `PlayTargetRing` mute settle: pauses each CSS pulse at its phase and overlays a shrink/fade; unmuting reverses it; speaker rings keep their behaviour.

## Browser audio (`src/lib/audio`)

Web-only; not a `packages/client-core` candidate.

- `level.ts` RMS, decibel mapping, thresholds, meter motion; `devices.ts` microphone list shaping; `preferences.ts` preference type, constraint and gain mapping, defaults, tolerant parse/serialize; `media-session.ts` pure Media Session mapping; `use-audio-preferences.ts` storage; `use-listener-media-session.ts` lock-screen metadata, Play/Pause and real playback state; `use-mic-capture.ts` devices, streams, one `AudioContext`/`AnalyserNode` per stream.
- Microphone preferences are one unversioned `hallspeak-audio-preferences` object, parsed field by field against `DEFAULT_AUDIO_PREFERENCES`. Stored values are mount-time defaults, never adopted live; writes merge field by field. Echo cancellation defaults to and emits explicit `false`. Never restore gain below `MIN_RESTORED_GAIN`. Enabling browser auto gain forces the app `GainNode` to unity without discarding the stored gain.
- Open a stream before enumerating (labels are empty before permission); collapse the `default`/`communications` aliases. Release capture only through the path that stops tracks and closes the context.
- Meter values and thresholds are positions on the `METER_FLOOR_DB`-to-full-scale decibel scale. Use `getFloatTimeDomainData`, never the byte API. Fill uses a timestamp-driven one-pole filter (`ATTACK_MS` 20, `RELEASE_MS` 280); `levelStatus` and `data-peaking` use a decaying peak-hold of raw RMS (`HOLD_DECAY_MS`). `speaker-studio.tsx`'s `SIGNAL_POLL_MS` latch stays raw so smoothing cannot delay Go live. See `docs/solutions/ui-bugs/a-gesture-gated-audiocontext-deadlocks-a-signal-gated-control.md`.
- Media Session is best effort. On Android the listener loops an unmuted silent WAV carrier (`media-session-carrier.ts`, `use-media-session-carrier.ts`) only while listening; never mute it or zero its volume; position duration stays `Infinity`; an unrequested pause is the interruption signal. See `docs/solutions/integration-issues/loop-an-unmuted-silent-file-so-android-grants-a-webrtc-listener-media-focus.md`.

## Speaker studio

- Chrome's permission prompt is invisible to an agent driving the devtools MCP; ask the human to grant it first (`docs/solutions/workflow-issues/browser-permission-prompts-stall-the-agent-silently.md`).
- Pre-flight and on air share `AppHeader` and `StudioTitle` (centred badge, event name in muted body type, channel `h1`).
- On air from `lg` is two columns: a stage (title, mute target, connection line, End broadcast, listener link), sticky, and in a window too short for all of it stuck further up so that End broadcast stays on screen; and one panel list in DOM order (screen-awake chip, listener reports, AI text, stats, input level, audio settings, listener history). A new panel is one appended line — no `order-*`, no per-breakpoint grid. Below `lg` End broadcast and the link sit at the page foot, rendered twice with one copy hidden per breakpoint (never CSS-reordered, which would break tab order).
- `ListenerReports` mounts only while it has reports, a recent resolution, or a tally unknown for two seconds. Its announcements, pre-flight's colleague alert and checking note use `sr-only` live regions that stay mounted.
- `ListenerHistoryPanel` draws the last hour as a step line, withholding the chart — never a line at zero — until a snapshot arrives and again once the socket drops, at one height in every state: a `Skeleton` for `WITHHOLD_GRACE_MS`, then an em dash. Its `recharts` figure is a `lazy` import: the studio and every guest channel page are one route, so a static import would ship the charting library to every listener.
- Pre-flight shows no listener count. `OnAirStats`' Listeners tile is withheld whenever no current count exists (before the first report, after the socket drops, while another studio holds the claim): a `Skeleton` for `WITHHOLD_GRACE_MS`, then an em dash with sr-only `STATUS_UNKNOWN` (`lib/withheld-reading.ts`), never `0`. `InputLevelPanel` carries no note.
- `AiTextPanel` shows only on air and only for a channel with a setup, at one height in every state but off. It shows the translation alone; `Show original` adds the original beside it, or above it below `lg`, where the body then grows. The empty states and the off note say that this is machine text. Once there is text, only an unavailable state adds a message, a row at the foot of the body that takes its room from the text. Every sentence it can say is in `lib/ai-text-copy.ts`; a status nobody has sent reads `Connecting…`, never a claim about the source. Text already shown stays through every state until the page closes. `lib/follow-scroll.ts` keeps the end in view until the reader scrolls up; a scroll event caused by a reflow does not count as that. `lib/arriving-words.ts` lets new words fade in one after the other, never holding one back for more than half a second, and never replays a word that is corrected or becomes final. `lib/number-ranges.ts` finds the numbers, which get a `number-muted` wash in both columns: digits only, with no rule for any language, so a Bible reference is marked by its numbers and nothing tells it from a time. The columns are `aria-live="off"`: read out loud they would talk over the speaker. Shown or not is remembered under `hallspeak-ai-text-panel`, on by default; the original under `hallspeak-ai-text-original`, off by default.
- The studio of a hidden channel shows no listener link, tile or history (`guestAccess`); while the settings are unheard it shows neither the link nor `Hidden from guests`.
- Handover UI: `speaker/handover-prompt.tsx` and `handover-countdown.tsx` on `speaker/handover-alert.tsx`; every string in `lib/handover-copy.ts` (tested against the audience-claim rule). The prompt is a non-modal row spanning both columns, offering `Hand over` only; the studio keeps transmitting until the swap completes. `studioBadge` reports this studio only, so pre-flight's badge always reads `Off air`; a colleague holding the channel is the warn-toned alert above the title. Pre-flight's `unknown` action raises no alert and is withheld by a disabled `Checking…` action. A completed handover, confirmed or forced, drops the producer via `use-media`'s `abandonProducer`, which sends **no** `media:close-producer`, and shows `SpeakerHandedOver` until the speaker leaves it. That screen says the mic is off, so `useMicCapture` is disabled for as long as it shows and opens the mic again in pre-flight. Only a studio that held the claim reaches it (`isHandedOver`); ending the broadcast goes to pre-flight even with a colleague waiting. Its `Listen to …` button opens the guest page in the same tab and is left out of a hidden channel. `SpeakerDisplaced` is only for an organiser ending the session.
- `studioBadge` reads `On air` or `On air · muted` only with a producer and connected audio (`isAudioConnected`), because the server accepts a producer before any audio path exists. Until audio first connects the badge reads `Going live…` over a `Connecting…` line; after a loss both read `Reconnecting…`; a link that ended for good reads `Off air`. `studioMediaHealth` reports a kept transport as connected only once it has a producer, so the badge and the line cannot disagree. The rings show only while live and connected.
- After `LINK_DROP_GRACE_MS` (30 s) without connected audio, counted from Go live or from the loss and never restarted by a rebuild, the broadcast ends and pre-flight shows `BroadcastFailureAlert` above the title, before any colleague alert. Its copy is in `lib/broadcast-failure-copy.ts` (tested against the audience-claim rule). It clears on Go live, on a granted handover and on a handover request; ending by hand shows nothing.
- A Go live calls `use-media`'s `prepareSend` first, which discards a send transport that is not connected together with its recovery attempts; a granted handover calls it only on the run that puts the studio on air. Ending withdraws a produce still in flight, and a producer that opens anyway is closed on the server.
- Screen wake lock is held for the life of `SpeakerOnAir` via `lib/use-screen-wake-lock.ts`, best effort, re-requested on `visibilitychange` to visible; it runs on every platform. `ScreenAwakeNotice` shows only on handhelds; its three labels in `lib/screen-awake-copy.ts` are distinct sentences (granted: `Keeping the screen awake`; unsupported/refused: `Screen may dim`; pending: the instruction). The dialog always states the microphone warning; nothing is stored.
- Speaker reconnect preserves the effective mute state (below and root media recovery). The mic target works from the first press and through an outage: without a producer the captured track carries the mute, and `startProducing` reads the state as the request leaves and corrects both sides if it changed in flight. A producer that disappears mid-broadcast is a drop (`producerDrop`) and restarts by itself; a first start that fails is recorded as one too. A failed mute control resolves to **muted** (`rollbackMutedAfterFailure`), except while the socket is down, where the last press stands; a mute during the outage rewrites the pending `lastEnd`; the studio follows the server's mute snapshot (`studioMute`) only while `isLinkUp` is true and the snapshot names its own producer, shows a press at once while its request is unanswered, and sends its own state again when the first such snapshot disagrees. An incoming interpreter's mute is refused with `channel_taken` until the claim moves, and that refusal leaves the local state alone.

## Control page (`components/voice`)

- `routes/events/$pin/$slug.tsx` opens `VoiceChannel` instead of the studio when the code belongs to an AI voice channel. It never asks for a microphone, and has no go live, End broadcast or handover.
- Every sentence it says about the voice is in `lib/voice-copy.ts`, derived from the one `voice:state` snapshot. Once the connection is lost the snapshot is `null`, and the page claims nothing about the voice.
- Listening in plays over the page's own socket, so it is not counted, and warns that it starts a paid voice when nobody else listens. It lasts through a mute or an interruption, and ends when the voice goes off air or the page loses its connection.
- The words are the `AiTextBox` of the interpreter's panel. Shown or not is remembered under `hallspeak-voice-text`, by default open from `lg`; the choice to show the original is shared with that panel.
- A disabled channel (`403 channel_disabled`) is asked for again every five seconds and opens by itself. A replaced code gets wording for a control link; `lib/public-channel-route.ts` finds the kind out from the public view.

## Auth screens

- Setup wizard (`routes/setup.tsx`, two steps) and sign-in (`routes/login.tsx`) share `components/auth/auth-card.tsx`, `password-field.tsx`, `password-checklist.tsx`; `lib/password-rules.ts` is the pure half. The admin header's account menu (`components/admin/account-menu.tsx`, labelled with the username from the session entry) holds `AI settings` (a page, `routes/admin/_shell/ai-settings.tsx`), `Change password` (a dialog), the light/dark switch and sign-out; no account settings screen. Sign-in and setup responses carry `username` because they seed the session entry.
- State comes from `GET /auth/session` (`lib/auth-queries.ts`), read by `beforeLoad` on `/`, `/admin`, `/setup`, `/login`. A 401 from any admin call invalidates that entry and then the router; `/auth/*` is excluded.
- After setup and sign-in, **seed** the entry from the response rather than invalidating: `ensureQueryData` returns the stale signed-out value during a refetch.
- `?redirect=` is accepted back only as an internal router path.

## Admin

- Three axes, one element each: broadcast is the channel row badge (the one admin element on `live` tokens), audience the `N listening` line (only while on air), availability the enable switch. No `Enabled` chip. Events-list channel chips stay on the enabled wash.
- Live state comes from `GET /admin/live`, polled every 5s — admin has no PIN, so no socket. `AdminLiveEvent` is its own schema and cache entry, kept out of `AdminEventDetail` so polls don't fight optimistic patches in `admin-queries.ts`.
- A failed or pending poll withholds: `useAdminLive` carries `known: false`, screens print an em dash with visually-hidden `Status unknown`. Screens still load with media down.
- Live-aware warnings (`lib/admin-live-warning.ts`): the four destructive dialogs add a line only when the target is on air; enable switches confirm only on the way off; a withheld poll warns about nothing.
- The channel and event forms can outgrow a short window, so their dialogs scroll inside (`FORM_DIALOG` in `components/admin/form-dialog.ts`).
- The channel form leaves `aiText` out of a save unless it could offer the choice (`channelSettings`), so a missing key or a failed request never clears a stored setup. Hiding a channel does clear it.
- Disabling or deleting a source channel names the channels whose AI text or AI voice depends on it (`sourceWarning`), whether or not anyone is on air.
- The kind of a channel is chosen when it is created and shown as a chip afterwards. An AI voice whose source was deleted cannot be saved until another is chosen. Every warning about an AI voice speaks of its guests, not of an interpreter.
- `AI settings` holds one card per feature, each with its own key.
- The events table is CSS-grid rows, not `<table>`. Creating an event lands on its detail page.

## Venue prints (`src/lib/print`, `src/components/print`)

- The PDF is generated in the browser and the preview is that same file drawn on a canvas; never add an HTML copy of a template. `lib/print/pdf-engine.tsx` and `lib/print/draw-page.ts` are only ever imported dynamically: they bring the renderer, the print fonts and pdf.js, which no other screen may load.
- `@react-pdf/renderer` is pinned exactly, because click-to-edit reads its internal layout tree in `lib/print/layout-positions.ts` and nowhere else. Before changing the version, read `docs/solutions/architecture-patterns/keep-an-undocumented-library-structure-behind-one-adapter.md`.
- `lib/print/fit.ts` decides every size, line break and cut from the print fonts' own widths, and templates print those lines as they are. A new text goes in `texts.ts` and `boxes.ts`, never straight into a template. The field warnings and the footer count read the same result.
- Every line goes through `PrintedLine`: a box sized to its text loses the whole line to a rounding error.
- Fonts are static WOFF, one family per subset, Space Grotesk before Noto Sans (`lib/print/fonts.ts`). A character neither has is reported on its field. Arabic, Hebrew, Chinese, Japanese, Korean and Indic scripts are not covered.
- Print colours are fixed in `lib/print/palette.ts`, independent of the theme; the logo's own are in `print-logo.tsx`, redrawn as plain gradients because the renderer cannot blend.
- Reworded texts persist under `hallspeak-print-wording`, as differences from the defaults: one general set, and one per channel name for an event whose only enabled channel it is. An AI voice has a set of its own, apart from an interpreter's for the same language, because a single AI voice is printed without a mark and only the wording says what it is. Event name, description and languages are never stored. Which set applies follows the event, never the languages edited for one printout.
- A language is a name plus whether it is an AI voice, and renaming never drops the second. The mark (`aiMark`) is wording like any other text; empty prints `AI voice`, so it can never be left out. A mark too long for its chip is cut before the name disappears.
- The QR code, PIN and address are not editable, and the PIN is never part of an editable text.
- `Print` sends that same file to the browser's print dialog through a hidden frame (`lib/print-blob.ts`). Phones and tablets cannot print a PDF from inside a page, so they print the page drawn at 300 dpi (`lib/print-sheet.ts`). Either saves the file if the dialog cannot be opened.
