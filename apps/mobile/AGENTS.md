# apps/mobile

Rules local to the Expo listener. Repo-wide rules, the socket protocol, media recovery and versioning live in the root `AGENTS.md`; `README.md` here is the contributor-facing setup guide.

## Platform and build

- Expo SDK 58 + React Native 0.88. Targets a **custom dev client, never Expo Go** (`expo-camera`, `expo-sqlite`, `react-native-svg`, `react-native-webrtc` and the local audio module are native). A native dependency or config change needs a dev client rebuild; Metro alone will not pick it up.
- `ios/` and `android/` are generated, gitignored and never hand-edited; native configuration belongs in `app.json` and config plugins. `modules/hallspeak-audio` is a tracked local Expo module, autolinked by prebuild.
- `app.config.ts` derives `version` from `package.json` and applies the development variant. TypeScript 7.0.2 has no `transpileModule`, so the Expo CLI loads the file through Node's type stripping: erasable syntax only (no `enum`, `namespace` or parameter properties), and `npx expo config` is the check.
- `APP_VARIANT=development` (set by the `start`, `prebuild`, `ios` and `android` scripts and by the `development` EAS profile) builds the dev client as `Hallspeak Dev`, bundle id and package `app.hallspeak.mobile.dev`, scheme `hallspeak-dev`, without the `open.hallspeak.app` associated domain or intent filter, so it installs beside the store app. Store builds never set it. Switching variants in one checkout needs `prebuild` (which cleans).
- SDK 58 facts: `edgeToEdgeEnabled` is no longer accepted; `userInterfaceStyle: "automatic"` no-ops without `expo-system-ui`; the `expo-camera` plugin's `cameraPermission` supplies `NSCameraUsageDescription`, without which iOS kills the app on camera use.
- The SDK 58 template adopts the `UIScene` lifecycle, without which an app built with Xcode 27 crashes at launch on iOS 27. No option switches it on.
- Android release builds shrink code with R8 by default and the dev client does not, so a class removed by mistake fails only in a release build. Test native changes in one (`README.md`, Testing a release build).
- Bundle id and Android package `app.hallspeak.mobile` are immutable once a store has seen them.
- `@config-plugins/react-native-webrtc` declares `RECORD_AUDIO` and `SYSTEM_ALERT_WINDOW`; both are blocked in `app.json`. It also writes an iOS microphone usage string, which `microphonePermission: false` on `expo-camera` deletes because the listener never opens the microphone. That works only while `expo-camera` is listed before it in `plugins`. Code that opens the microphone must restore the string first: iOS kills an app that asks without one.
- No `dev` script, deliberately: root `pnpm dev` would otherwise start Metro. Use `pnpm -F @hallspeak/mobile start`.
- `tsconfig.json` extends `["../../tsconfig.base.json", "expo/tsconfig.base"]` **in that order** (later wins; the repo base supplies strictness). **No comments in that file** — `expo start` rewrites it.

## EAS builds and submission

- `eas.json` profiles `development`, `preview` and `production` all extend `base`, which pins Node to an exact 26.x and pnpm to the root `packageManager` version (the SDK 58 images ship Node 22, which the root `engines` rejects) and sets `MEDIASOUP_WORKER_BIN`, because EAS installs the whole workspace and the server's mediasoup postinstall skips its worker download when that is set (`docs/solutions/integration-issues/pin-mediasoups-prebuilt-worker-to-a-kernel-line-the-base-image-can-load.md`). Move those pins with `.nvmrc` and `packageManager`.
- `cli.appVersionSource` is `remote`: EAS owns iOS build numbers and Android version codes and increments them on every production build, local ones included. Never add `buildNumber` or `versionCode` to `app.json`; `version` still comes from `package.json` through `app.config.ts`.
- The `eas-build-post-install` hook (`scripts/write-build-env.mjs`) writes `EXPO_PUBLIC_COMMIT` to `.env.local` from `EAS_BUILD_GIT_COMMIT_HASH`, because EAS runs none of the scripts that set it for local runs. `src/version.ts` is unchanged.
- Signing credentials, the App Store Connect API key and the Play service account key live only in EAS. GitHub holds only `EXPO_TOKEN`, used by `.github/workflows/mobile-release.yml` alone. CI passes `--freeze-credentials`, so credentials are created or changed only from a maintainer's machine. `credentials.json`, `credentials/` and `google-service-account*.json` are gitignored; never commit a key.
- The `production` submit profile sends Android to Play's `alpha` (closed testing) track as a `draft` release, which is all a Play app still in draft state accepts; switch `releaseStatus` to `completed` once the store listing is complete. iOS goes to TestFlight by `ascAppId`. Promoting to the App Store or Play production is manual.
- No `.easignore`: EAS then archives what git tracks, which already excludes `ios/`, `android/`, `docs/` and secrets. An `.easignore` would replace that at the git root and have to mirror every ignore rule.
- The setup runbook and the local build fallback are in `README.md`.

## Contract and shared code

- Depends on `@hallspeak/contract` and `@hallspeak/client-core` as TypeScript source, never on `@hallspeak/web`. No build step is added to either package.
- `src/api/client.ts` gives each request attempt `REQUEST_TIMEOUT_MS` (8s) to reach response headers; a timeout settles as the client's `unavailable(503)`, which `shouldRetryApiQuery` retries, while a React Query cancellation still rejects as a cancellation. Body reading after the headers has no app-level deadline.
- Import contract subpaths only: type-only `./openapi` for payloads, `./patterns` for regexes, **type-only** `./socket` for the report vocabulary. Never the root barrel or `./schemas` (both pull in Hono). `__tests__/contract-resolution.test.ts` guards this.

## Tests

- `jest-expo`, not Vitest (Vitest breaks on any `react-native` import). `jest-expo` needs `@react-native/jest-preset` as a direct devDependency, at the React Native version.
- `jest.config.js` adds a `.mjs` transform and widens `transformIgnorePatterns` by one name for `lucide-react-native`'s ESM.
- Helper-only: never render a component. Screen logic lives in a pure module beside it (`src/screens/home-list.ts`, `scanner-state.ts`, `event-view.ts`, `channel-copy.ts`, `report-rows.ts`; `src/socket/reconnect.ts`, `status.ts`, `server-check.ts`; `src/media/stats-entry.ts`, `ice-clock.ts`; `src/audio/now-playing.ts`, `system-audio.ts`).
- Import `describe`/`it`/`expect` from `@jest/globals` (a real devDependency) and siblings by **relative path** — Jest does not resolve the `@/` alias.

## Routing

- `expo-router`: a file under `app/` is a route. Event and Channel are addressed by host and PIN (`app/events/[host]/[pin]/[slug].tsx`), not a stored record id, so a scanned code opens Event before anything is remembered. `src/links/route.ts` encodes nothing (a dot in a segment was verified to round-trip); it is the one place to change if a router version reserves the character.
- `app/+native-intent.tsx` unwraps `open.hallspeak.app`'s `url` parameter through `parseListenerLink`; malformed links go Home. Associated domains and verified intent filters need the external host's association files, which are separate work.
- Back controls follow fixed hierarchy: Channel dismisses to its Event URL, Event to Home, via `router.dismissTo`. Channel gives Android's system Back the same target, because a channel opened from a link or a scan while the app runs has no Event under it. Do not use the router's `withAnchor` for that: it creates Event without its host and PIN.
- Home's title is **Join**, not Listen: it opens speaker links too. A channel link carrying a non-empty `speaker_code` — entered, scanned or arriving through `+native-intent` — opens the `speaker-link` sheet via `destinationHref` in `src/links/route.ts`, which offers the system browser (`Linking.openURL`, never an in-app browser or WebView) or the listener channel. The app never sends, stores or logs the code. The sheet is addressed by validated host, PIN, slug and code and rebuilds the studio URL itself; it must never accept a URL param (`docs/solutions/conventions/a-registered-url-scheme-makes-every-route-param-untrusted.md`).

## Event connection

- `src/socket/provider.tsx` owns the event's one socket and publishes the socket, media leg, output route and report episode through one context. It is the nested layout `app/events/[host]/[pin]/_layout.tsx`, not a per-screen hook: the stack keeps Event mounted under Channel (two sockets otherwise) and sheet routes cannot take props.
- That layout declares its own `unstable_settings.anchor`, because the root's applies to the root stack alone: a deep link to a channel must still have Event underneath.
- The provider fetches `/api/version` before any event request or socket and applies the policy from `@hallspeak/client-core/server`. The result is a `ServerGate` context; the navigator stays mounted through every verdict and each screen renders the gate's message in its own chrome with a back action. A verdict comes only from an answer actually read: a failed refetch over a compatible server leaves the event connected. Strings live in `src/socket/server-check.ts`.
- Reconnect signals, none of which covers the others: returning to foreground reopens a suspended socket; the native session heartbeat reopens a socket found disconnected; a network change **cycles** the socket. The media ladder reads the same heartbeat (`src/media/ice-clock.ts`) and cycles the connection when a step stalls past `STALLED_STEP_MS` (12s, above Socket.IO's ack deadline; 3s over a transport already `failed`). Signalling is skipped while the socket is known disconnected. See `docs/solutions/integration-issues/drive-mobile-listener-recovery-from-a-native-clock-behind-a-locked-screen.md`.
- A transport failure shows one generic message naming no cause (React Native reports untrusted certificates and unreachable hosts identically); only a 404 reports a missing event.
- `src/version.ts` derives the mobile version from `package.json` for the handshake.

## Media shell (`src/media`)

- A receive-only port of the web media shell; the produce branch is absent, not dead code. Thresholds and step decisions come from the shared media state in `packages/client-core`.
- The mediasoup handler is named (`ReactNative106`, typed against mediasoup-client's union so a rename fails `pnpm typecheck`); detection would read a browser user agent. `registerGlobals()` runs at app entry. `react-native-webrtc` switches on all of its JavaScript loggers at import, so app entry also limits them to errors in a release build.
- `createConsumerRequests` (`packages/client-core`, shared with web) allows one consume in flight per channel. It is held on the hook, not on the session: after a reconnect the first consume is requested before a session exists, and a second one then plays a stream nothing can stop.
- When the recovery ladder gives up, the Channel screen offers a session restart (there is no page to reload).

## Native audio module (`modules/hallspeak-audio`)

Owns the platform audio session, Android `mediaPlayback` foreground service, system media controls, output route and volume readings, recovery clock and network watch. It exists because no maintained package shows lock-screen controls for audio it doesn't play.

- **iOS output**: libwebrtc plays through `PlaybackAudioDevice`, an output-only RemoteIO unit handed to `react-native-webrtc` as `WebRTCModuleOptions.audioDevice` by an app delegate subscriber before that module loads. The session is `.playback`, mode default, activated explicitly, with this module as its single owner (`expo-audio` is not installed). Never return to libwebrtc's built-in device: it needs `playAndRecord`, which plays as a call. An interruption is reported as `onRemotePause`; one iOS marks resumable as `onRemotePlay`; playing again restarts the unit. See `docs/solutions/integration-issues/play-ios-webrtc-listener-audio-as-media-through-a-custom-audio-device.md`.
- **Artwork**: the lock-screen and notification art is the app icon, rendered from `assets/brand/app-icon.svg` to `ios/Artwork/now-playing.png` (2048px, a resource bundle) and `android/src/main/res/drawable-nodpi/hallspeak_now_playing.png` (1024px, scaled to 720px at runtime). Re-render both when the icon changes.
- **Android stream**: remote audio plays on the media stream through a `JavaAudioDeviceModule` with media attributes injected into `MainApplication.onCreate` by `plugins/with-media-stream-audio.js`. Setting the audio manager mode does not do this. See `docs/solutions/integration-issues/play-react-native-webrtc-remote-audio-on-androids-media-stream.md`.
- **Android service**: type `mediaPlayback`, never `microphone`. Activation is idempotent both ways so the 30-second hold can span it (Android refuses to start a foreground service from the background). The session follows the guest's **request**, not the consumer: controls withdraw only when `listening` ends, so drops, reconnects, holds and pauses keep the session and report paused. The controls' `playing` follows the consumer.
- **Audio focus** (Android): a `MediaSession` is not a focus request. Request `AUDIOFOCUS_GAIN` with media attributes via `AudioManagerCompat`, `setWillPauseWhenDucked(true)`, at activation and again on the way to playing. A loss arrives as the same `onRemotePause` as the lock screen; resume from a transient loss, not a permanent one.
- Refused activation retries with capped backoff. `POST_NOTIFICATIONS` is requested before first activation but never depended on.
- Controls offer play and pause only: every seek/skip/scrub command disabled on iOS; unknown duration on Android.
- Output route and media volume are read and emitted as events (Android: `AudioDeviceCallback`, `ContentObserver`; iOS: route notification, `outputVolume`). Android's route is ranked by Android's own precedence because `communicationDevice` doesn't describe the media stream.
- Recovery clock: Android holds `PARTIAL_WAKE_LOCK` and emits `onTick` every 2s; iOS mirrors it with a main-runloop `Timer` while the session is active. `onNetworkChange` fires only on a real default-network change (Android compares network handles, iOS interface types).

## No audio settings

The app states the platform's audio settings and offers no control that would duplicate or fail: no Audio sheet, volume slider, mute or output picker; the Channel screen has no audio readout; only the Report sheet's self-check reads media volume. On Android an app can pick the output device only for the call stream, and the media stream wins; iOS's `AVRoutePickerView` is deliberately unused for parity. Do not reintroduce any of it (including `react-native-webrtc`'s per-track `_setVolume`) without revisiting that fork — reasoning in the Android media-stream doc linked above.

## Visual system

- A token module over plain `StyleSheet`, not NativeWind (Tailwind 3 vs web's Tailwind 4).
- `src/theme/tokens.ts` holds both schemes as **hex** (no `oklch()`/`color-mix()` in React Native). Dark `--destructive-muted` and `--destructive-border` are converted from the web's `oklch()`. Hover overlays and `--primary-hover` are omitted; pressed state belongs to `Pressable`. `primaryMuted` is the selection wash (a chosen row), never `live-muted`.
- `withAlpha(role, alpha)` spells `color-mix(<role> N%, transparent)`; never a second hex.
- `screen` type step is 38px (the web's phone size). Ramp resolves `rem` against 16px and tracking `em` against its own step. Display steps name `SpaceGrotesk_600SemiBold`, loaded with `useFonts` behind the splash (not the `expo-font` plugin, whose paths point into pnpm's store).
- Icons come from `lucide-react-native` per-icon subpaths, never the barrel; `src/components/icons.ts` is the registry and its test pins the set.
- `src/theme/scale.test.ts` fails on a colour literal or `fontSize`/`fontWeight`/`fontFamily` outside `tokens.ts` and `typography.ts`; the scanner (over a live camera feed) is its one named exemption.
- Spacing is **not** scanned. `spacing` holds roles (`gutter`, `overlay`, `panel`, `action`, `touch`, `pill`, `control`); a one-off padding stays a literal. A token earns a place only when the same measurement means the same thing in more than one place.
- `primary` (teal) is what can be pressed; `live` (green) is audio moving.
- Every fixed-size circle states half its own box rather than `radius.full` (Android drops an oversized radius and draws a square).

## Native components

- `@expo/ui` supplies only the switch, slider, picker and the iOS header overflow menu, each behind one local wrapper. The menu is `header-menu.ios.tsx` (SwiftUI `Menu` whose label is the 38px glass disc, SF Symbol items) with `header-menu.tsx` for Android: a React Native popover anchored under the 48px target (16dp tonal `surfaces.high`, lucide icons, ripple rows), because `@expo/ui`'s Compose `DropdownMenu` exposes only a container colour — no shape, no elevation, and icons only as XML vector assets. Both take `shareHref`. Text fields are React Native's own (`@expo/ui`'s draws no Android container). Brand-bearing controls, including Home's full-width actions, are plain React Native.
- Every `Host` passes `matchContents={{ vertical: true }}` and `seedColor` (omitting it opts into Material You, letting wallpaper blur teal vs green).
- Liquid glass is gated on `isGlassEffectAPIAvailable()`, not iOS version; Android never gets it. A `GlassView` ignores flex — give it a measured width. Glass tint is opt-in (tinted clear glass over light ground renders solid). Never set `opacity: 0` on a glass view or its parent; animate `glassEffectStyle` to `'none'`.
- `ScreenGlow` is iOS-only, behind Home and the Channel thumb line. The Channel screen's upper wash belongs to `ListenTarget` itself. Event has no glow.
- Every screen draws its header as content (`ScreenHeader`); the navigator supplies none. iOS: a glass disc with a chevron only. Android: Material's flat 48px target, no elevated bar. Background runs under the header. Its top inset is corner-adapted, as is the scanner's, which keeps both clear of the iPad window controls. Its optional `menu` slot replaces the balancing spacer at the same width; Event and Channel put `HeaderMenu` there (`Share event` only once the screen has read its event, plus `Appearance`). Home keeps its own Appearance button.

## Screens

- Scanner: one layout on both platforms (close, left-aligned title, prompt, wide action beside the torch), glass on iOS, Material filled button and squircle on Android. No simulator substitute for the camera path.
- Event picker: separate cards on iOS, one connected list on Android (`connectedListShape` in `src/theme/shape.ts`, shared by sheets). An on-air row takes the `live` wash with a `primary` play disc; an offline row carries a chevron and no play affordance, outlined on iOS and borderless on Android, where the connected list already separates rows by tone.
- Loading: a screen waiting on a read draws its skeleton from `Placeholder`/`PlaceholderLine` (`src/components/placeholder.tsx`), never failure copy. A placeholder pulses opacity and holds its resting frame under Reduce Motion (`placeholderFrame`); `PlaceholderLine` stands on an invisible line of the same type step so the text replacing it lands without moving anything. Skeletons share their loaded view's styles rather than copying numbers (`eventLayout` in `event-skeleton.tsx`, `channelRowStyles` in `channel-row.tsx`). One accessibility line per skeleton announces loading; the blocks are hidden.
- Event: `eventScreenState` resolves bad route, blocked, error, loading, ready in that order; loading covers the server version check as well as the event request, and a failed refetch over a shown event stays ready.
- Channel: an unread channel prints neither online nor offline label; the badge slot is held in every state. Before the first read the badge and name slots draw placeholders and `ListenTarget` stays in place, disabled and busy, with no spinner. The report action mounts only while listening. `ListenTarget` shows a native spinner during the `holding` grace, stays at full opacity, disables taps and reports busy to accessibility.
- AI voice channels: `AiVoiceChip` stands beside the name in the picker and under it on the Channel screen, and the system controls add it to the title. `waiting` shows the spinner and can be pressed to stop, unlike `holding`; the controls keep reporting playing meanwhile, because the consumer stays open. A server older than the feature sends no `kind`, which reads as interpreted.
- No copy tells a guest to pull down: there is no pull-to-refresh.
- Listener rings: on mute, stop expanding then shrink and fade over 280ms; unmuting mid-transition resumes from the current phase; animations are cancelled while idle and on unmount.
- The design's "on air for N minutes" sentence is on the forbidden-claim list: the public payload has no broadcast start time.

## Sheets, dialogs and storage

- Sheets (`link`, `speaker-link`, `[slug]/report`) are `expo-router` routes with `presentation: 'formSheet'`, not a sheet library. Each owns its title and dismiss control as content (Android caps detents at three and renders no header inside a form sheet). `SheetChrome` puts header and body in **one** scroll container; its close control is a glass disc on iOS (like the header's back control) and a flat `secondary` circle on Android.
- Presentation follows each platform's own pattern rather than one shape for both. `share-event` is a full-height form sheet on iOS (`sheetAllowedDetents: [1]`: a half detent shrank the code held up to be scanned) and Material's full-screen dialog on Android (`FullScreenDialog`, `FULL_SCREEN_DIALOG_OPTIONS`). Appearance is a native SwiftUI `Picker` on iOS (`appearance-picker.tsx`: inline in Home's appearance menu, a submenu in the header menu) and Material's radio dialog on Android (`app/appearance.android.tsx` on `MaterialDialog`, `DIALOG_OPTIONS`: `surfaces.high`, 28dp corners, flat radio rows, a Cancel text action, `scrim` at black 32%, no close icon). `app/appearance.tsx` only redirects Home: iOS never routes there.
- `share-event` leads with the event name (read from the event query cache, not fetched) over a muted `PIN 416 931` line, then a QR code sized to the screen up to 320pt (`qr-code.tsx`, drawing `drawQr` from `@hallspeak/client-core/qr` with `react-native-svg`, the logo as the `logo-mark-qr` raster because react-native-svg lacks multiply blending, laid over the SVG as a React Native `Image` sized in points because react-native-svg decodes a raster at its viewBox size) and a compact Copy link; no download and no system share sheet. Like `speaker-link` it is addressed by validated `server`/`eventPin` params and rebuilds `eventListenerUrl` itself — never the channel.
- Appearance opens from the Home header and the Event/Channel header menu, applies on selection, defaults to System, and stores `system`/`light`/`dark` under `hallspeak-appearance` in `expo-sqlite/kv-store`. The theme provider restores it synchronously at boot and syncs React Native's native appearance override (`unspecified` for System). A failed write keeps the session's choice; Android's dialog stays open with an inline message, iOS's menu raises an alert.
- History lives in `expo-sqlite/kv-store`, not `expo-secure-store` (Keychain API, truncates past ~2 KB); synchronous reads paint pinned rows on the first frame. A row records **no channel**. Availability is checked only when tapped — never a launch sweep, which would be slow and disclose to servers where a person worships. Only the guest removes a row; an unreachable event is marked and kept. Home re-reads on focus and on pull.
- Pinning is a visible star button; Remove is also an accessibility action (gestures aren't reachable under VoiceOver/TalkBack). Removal is not confirmed; a snackbar offers Undo.
