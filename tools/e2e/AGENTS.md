# tools/e2e

Playwright suite that drives the built Docker image in Chromium, Firefox and WebKit. It blocks merging, so it stays small.

## Running it

- `pnpm -F @hallspeak/e2e exec playwright install chromium firefox webkit` once, and again after a Playwright upgrade.
- `pnpm e2e:image` builds `hallspeak-e2e:local`. The suite never builds it, so rebuild after changing the app or it tests the old code.
- `pnpm e2e` runs everything; `pnpm e2e --project=webkit recovery` runs one engine and one scenario.
- `HALLSPEAK_E2E_ADDRESS` overrides the address announced for audio, which defaults to this machine's first external IPv4 address. Set it when a VPN makes that the wrong one.
- On Linux, Firefox needs an audio output. Without one it stalls and looks like an app failure; a PulseAudio null sink is enough.

## Rules

- Every attempt gets its own empty stack from the `stack` fixture, or a retry would find the setup wizard already completed. The stack has one set of ports, so tests run one at a time.
- The image sits behind HTTPS because WebKit drops the `__Host-` session cookie on plain HTTP, localhost included.
- Sound is a peak level over a two-second window. Never compare pitch: WebKit does not return the frequency it was sent.
- The interpreter's signal is continuous. Chromium's default fake beep falls between the studio's level samples and leaves `Go live` disabled at random.
- WebKit has no fake microphone, so `src/microphone.ts` replaces capture with a generated tone. Replace browser methods on the prototype, never on the instance: WebKit may collect the instance and drop the replacement.
- `page.evaluate` counts as a user gesture. A check that audio starts without one must not run through it.
- Select by role and visible name. The badge is the exception, because the studio prints `On air` twice.
- The restart scenario stops the server in an orderly way. It proves nothing about recovery from a crash.
- `src/fake-gemini.ts` stands in for Gemini and runs in the test's own process, so that a scenario can take it away and bring it back. The stack always points at it; only the AI voice scenario starts it. The suite never needs a real key.

## Adding a scenario

Add one only for a failure that unit tests cannot see and that would leave guests without audio. Before it lands, watch it fail for the reason it names, then pass 10 times per engine with `--retries=0 --repeat-each=10`.
