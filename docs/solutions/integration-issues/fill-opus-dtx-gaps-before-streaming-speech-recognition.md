---
title: Fill the gaps an Opus sender leaves in silence before streaming to speech recognition
date: 2026-12-26
category: integration-issues
module: apps/server/src/core/ai-text
problem_type: integration_issue
component: media_pipeline
severity: medium
symptoms:
  - "The last words before a pause stay unsettled for about eight seconds, then all settle at once"
  - "Transcription keeps up while somebody talks and falls behind only when they stop"
  - "No error appears on either side, and the audio sounds right to every listener"
applies_when:
  - "Passing Opus from a WebRTC producer to anything that measures time by the audio it receives"
root_cause: missing_audio_during_silence
resolution_type: code_fix
tags:
  - opus
  - dtx
  - mediasoup
  - speech-recognition
  - ogg
---

## Problem

The server passes a channel's Opus packets to a speech recognition service without decoding
them. While somebody spoke, words settled after about a second. When they paused, the last
words of the sentence stayed provisional for 8.2 seconds, although nothing had failed.

## Cause

Producers here use Opus DTX: in silence a browser almost stops sending, with roughly one packet
every 400 ms in place of twenty. A listener's jitter buffer hides this, because the RTP
timestamps say how much time each gap stands for.

A recognizer that is fed a stream of frames has no such clock. It counts the audio it has
received, so a pause of several seconds reaches it as a fraction of a second, and it settles a
sentence only after it has heard enough silence.

## Resolution

`OggOpusPacker` in `core/ai-text/ogg-opus.ts` compares each packet's RTP timestamp with the end of
the packet before it, and fills the difference with 20 ms Opus silence frames (`f8 ff fe`). The
same pause then settled after 0.7 seconds.

Three details matter:

- Only gaps of up to one second are filled. A longer jump is a mute or another producer, whose
  timestamps start at a random value and say nothing about elapsed time.
- The difference is taken as a signed 32-bit number, because RTP timestamps wrap.
- A packet that arrives late is dropped. The place it belonged in has already been filled.

## Notes

- Filling happens when the next packet arrives, so it depends on DTX still sending its occasional
  packet. A paused producer sends none: the stream manager asks the service to finalize when the
  source mutes, and closes the stream after ten seconds.
- Turning DTX off for the producer would also fix it, at the cost of constant traffic to every
  listener for the sake of a feature most channels do not use.
- The service sends messages even through long silence, with a longest gap of 7.2 seconds in five
  minutes. A stream that says nothing for 20 seconds while audio goes in is therefore treated as
  dead.
