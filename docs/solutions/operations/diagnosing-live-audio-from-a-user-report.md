---
title: Diagnosing live audio from a user's description, with no monitoring stack
date: 2026-08-18
category: operations
module: apps/server/src/core/media
problem_type: operational_issue
component: media_pipeline
symptoms:
  - "Audio sounds robotic or crackly for everyone on one channel while other events are fine"
  - "A group of listeners loses audio at the same moment rather than individually"
  - "New listeners cannot join while the ones already connected are unaffected"
  - "Audio works on the venue network and is silent from mobile data"
root_cause: capacity_limit
resolution_type: operational_procedure
severity: medium
tags:
  - mediasoup
  - webrtc
  - capacity
  - troubleshooting
  - self-hosting
---

# Diagnosing live audio from a user's description

## Problem

A Hallspeak deployment has no monitoring stack, by design: it runs on a NAS box or a
consumer server in a church or a school, and nobody is watching a dashboard. A support
request is the only telemetry that exists, so the description of the symptom has to be
enough to identify the cause.

## The symptom ladder

These appear in this order as one event outgrows its single CPU core. One event is capped
at one core deliberately — nothing is piped between routers — so this ladder is the
expected failure sequence rather than a set of unrelated faults.

1. **"It crackled at the start, then was fine."** Join-burst CPU spike. ICE and DTLS
   negotiation is expensive, and a hundred people opening the link at once saturates the
   thread briefly. Self-clearing, and not a capacity problem in itself.
2. **"It sounds robotic for everyone on that channel."** Steady-state saturation of that
   event's router thread. Other events being unaffected is the distinguishing sign.
3. **"A bunch of people lost audio at the same time."** The same saturation, now delaying
   keepalives, so listeners fail together rather than individually.
4. **"New people can't join but the ones already listening are fine."** Contention has
   reached the signalling thread and the 8s handler timeout is firing.
5. **"Everyone dropped."** Process level. Recovery is a restart; clients renegotiate from
   capabilities on their own. Listener playback returns to idle because link loss clears its
   bounded recovery hold.

## What the log gives you before you ask for anything

`LOG_LEVEL` defaults to `info`, and that default is sized so that a log pasted straight
out of `docker compose logs` answers the checks below on its own: it carries the server
version, the media configuration, both trusted-proxy misconfigurations, the three silent-failure
warnings (a transport that never connected, a producer receiving no RTP, a consumer
sending none), worker death and replacement, room-creation failure, socket handler
timeouts, unhandled errors, and a per-channel timeline of going on air and off air with
the listener count at each boundary and the peak between them, and the opening and closing of
each AI text stream and AI voice session. The timeline's cost is
flat per event — there is no record per listener at this level — so a healthy
hundred-listener event and a healthy five-listener one produce comparable volume. The silent-failure
warnings are per connection, so a deployment carrying no audio at all is loud in
proportion to its audience; that is the signal, not noise.

What the default level does **not** carry: a transport that connected and later dropped,
and a DTLS failure after a successful handshake. Both are per-connection narration and sit
at `debug`. Every record carries a timestamp the server emits itself and the subsystem it
came from.

`LOG_LEVEL=debug` adds the per-transport narration: creation with its offered candidates,
ICE and DTLS progress, the selected candidate pair, close, and the short transport
identifiers that go with them. `LOG_LEVEL=trace` adds **the network addresses of the
people listening**.

Ask for a raised level only when the default has not settled it, and say this when you
ask: raise it, reproduce the problem, put it back, and **read the excerpt before pasting
it into a ticket**. `trace` names guests' addresses, and writes them to `/data/logs` as
well as to the screen, where they stay for a fortnight — so the operator is deciding about
a retained record, not a moment on a screen. Whether that disclosure
is acceptable for a particular congregation is their judgment, not ours.

## First things to check, in order

1. Ask the affected listener what their active Channel screen says. **"Interpreter muted"**
   means the Producer still exists and the Channel is still Live; the interpreter paused it
   intentionally, so audio resumes without any infrastructure repair. Admin and Channel lists
   remain "On air" in this state by design. See
   [Separate channel liveness from listener mute state](../conventions/separate-channel-liveness-from-listener-mute-state.md).
2. The process is alive, and the version on its first log line is the one they think they
   are running.
3. The announced address in the startup log is the router's public address. A stale value
   is the most common silent failure: the candidates are well-formed and unreachable, and
   nothing errors anywhere. On a dynamic residential IP this is a DDNS problem. The
   default level says so from the other side too: a transport that has not connected
   within the silence window warns, with nothing turned on.
4. The guest link works from off the venue network — open it on mobile data. Silence there
   with audio on the LAN means the announced address is wrong.
5. The number of `mediasoup-worker` processes matches the configured worker count. The
   startup line prints the count against the detected core count; under Docker
   `os.cpus()` reports the host's cores rather than a `--cpus` quota, so a mismatch there
   is a misconfigured container.
6. If only one event is affected, its listener count against the capacity guideline. The
   channel timeline gives it without asking: each off-air line carries the peak reached
   while that channel was live.
7. Whether the channel was live at all at the time they name. The timeline's on-air and
   off-air lines, and the claim moving between studios, settle "it went quiet at 10:15"
   against "nobody was broadcasting then" without a round trip.
8. If a reverse proxy fronts the deployment, whether either trusted-proxy warning fired.
   Both are silent failures otherwise: a listed proxy that appends no forwarded header
   puts every visitor in one throttle bucket, and a forwarded header from an unlisted
   address is discarded.

## "There is no text in the AI text panel"

Text and audio fail separately, so this says nothing about the audio. Ask what the panel says
first: it names the cause in every state, and the operator guide lists what to do about each.

The log settles the rest at the default level. Every stream writes `AI text stream opened` and
`AI text stream closed`, with the event, the source channel, the language and a stream number, and
the closing line carries how long it was open and a `reason`:

- **No opened line at all.** Nobody wanted the text: the source was off air, disabled or muted, no
  interpreter was on air with the panel on, or no key is saved.
- **`source paused` or `source ended`.** The source channel muted, dropped or ended its broadcast.
- **`not needed`.** The last interpreter switched the panel off or went off air, or the admin changed
  the setup.
- **`key_rejected` or `no_credit`.** The admin has to act. It is tried again every minute.
- **`temporary`, repeating.** The server cannot reach the provider: a firewall, DNS or an outage
  there. It is tried again after 1, 2, 4, 8 and 16 seconds, then every 30.
- **`refused`.** The provider will not take the request, usually because it dropped the chosen
  language. The warning before it, `the provider ended a stream`, carries the error code and type.
- **Opened, never closed, and the panel stays on `Starting…`.** The provider is connected and hears
  no speech. Check the source channel's microphone as for any silent channel.

The words themselves are never logged, so a wrong translation cannot be diagnosed from a log.

## "The AI voice says nothing"

First ask whether the channel carries the `AI voice` mark, and whether its source can be heard. A
silent source is an ordinary audio problem, and the voice follows it. Then ask what the control page
says: it names the cause in every state.

An AI voice appears in the channel timeline like an interpreter. Behind it, every session with the
provider writes `AI voice session opened` and `AI voice session closed`, with the event, the
channel, the language and a session number, and the closing line carries `durationMs` and a
`reason`:

- **On air, and no opened line.** Nobody was listening, the voice or its source was muted, or no key
  is saved.
- **`nobody is listening`.** The last guest left at least 20 seconds earlier.
- **`key_rejected` or `no_credit`.** The admin has to act. It is tried again every minute.
- **`temporary`, repeating.** The server cannot reach the provider, or the provider stopped
  answering; the warning `the provider stopped answering a session` tells the second. It is tried
  again after 1, 2, 4, 8 and 16 seconds, then every 30.
- **`refused`.** The provider will not take the request, usually because it dropped the language or
  the voice. It is tried again every minute.
- **Two sessions overlapping, about once an hour.** Normal. The provider limits a session to an
  hour, and the next one takes over at a pause in the speech.
- **Opened, no closed line, guests hear nothing.** The provider hears no speech, or guests have an
  ordinary transport problem: check for a silent-consumer warning.
- **`could not load the audio codec`.** Only AI voices are affected. The image is damaged or was
  built for another kind of processor.

The words are never logged, so a wrong translation cannot be diagnosed from a log. Songs are a known
weak spot: the voice may invent a sentence, which is why the guide asks operators to mute it.

## Capacity, and why the number is soft

Community figures put a mediasoup worker at roughly 500 audio consumers on cloud-class
CPUs. On NAS-class hardware a conservative planning figure is **150–250 listeners per
event**. This is an extrapolation, not a measurement — nobody has benchmarked mediasoup on
an N100 or comparable — so treat it as something to document and test against rather than
a fact. Whatever the real number is, an event that exceeds it degrades along the ladder
above rather than failing outright.

Each AI voice adds the work of decoding and encoding one channel, in the server's own process rather
than in a worker: about 3% of a core on an Apple M-series computer, whatever the size of the
audience. A saturated main thread shows as rung 4 of the ladder, for every event at once.

## Two things that are not the cause

- **The single shared UDP socket per worker.** Two hundred listeners at 20ms
  packetization is roughly ten thousand packets per second, orders of magnitude below
  where one socket's receive path contends. Recorded here so it is not reopened as a
  suspect when audio goes choppy; the cause will be the per-event core ceiling.
- **The jitter buffer.** It is deliberately left at the browser default. Enlarging it is
  the only latency knob left once forwarding is fixed, and spending it trades away the
  product's core requirement.

## A venue that blocks UDP

Every worker listens on TCP at the same port as its UDP one, so an institutional network
that blocks UDP still connects directly. A network that also blocks TCP to the RTC port
is not served.
