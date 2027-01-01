---
title: Play an iOS WebRTC listener's audio as media through a custom audio device
date: 2026-12-03
category: integration-issues
module: apps/mobile
problem_type: integration_issue
component: media
symptoms:
  - Listener audio stays on the phone speaker when Bluetooth earbuds connect
  - The volume buttons show the call volume slider, not the media one
  - iOS asks for microphone access and shows the recording indicator in a receive-only app
  - "`AUIOClient_StartIO failed (-66637)` and a silent track under the `.playback` category"
root_cause: wrong_api
resolution_type: code_fix
severity: high
tags:
  - ios
  - avaudiosession
  - react-native-webrtc
  - libwebrtc
  - rtcaudiodevice
  - receive-only
  - bluetooth
---

# Play an iOS WebRTC listener's audio as media through a custom audio device

## Problem
The mobile listener only receives audio, but libwebrtc's built-in iOS audio device plays through the voice-processing I/O unit. That unit only starts under `playAndRecord`, so iOS treats the app as a call: the call volume slider, a microphone prompt and the recording indicator. In practice, output also stayed on the phone speaker when Bluetooth earbuds connected, even with `.allowBluetoothA2DP` set.

## What Didn't Work
- **`.playback` with the built-in device.** The voice-processing unit cannot start under it: `AUIOClient_StartIO failed (-66637)` and a live track with no sound.
- **Tuning `playAndRecord`.** Mode default, `.defaultToSpeaker` and A2DP-only Bluetooth removed the earpiece routing and HFP call quality, but not the call-volume slider, the microphone or the stuck speaker route.
- **A second audio library.** Anything else that sets a category fights the owner of the session. `expo-audio` is not installed in `apps/mobile`.

## Solution
Replace libwebrtc's audio device instead of configuring around it. libwebrtc accepts any object implementing `RTCAudioDevice`, and `react-native-webrtc` passes `WebRTCModuleOptions.audioDevice` to its peer connection factory.

- `apps/mobile/modules/hallspeak-audio/ios/PlaybackAudioDevice.swift` is output-only: a RemoteIO unit with input disabled, whose render callback pulls 16-bit mono PCM at 48 kHz from the delegate's `getPlayoutData`. RemoteIO converts that client format to the current route's rate, so a route change never changes what libwebrtc is asked for. Recording methods return `false`.
- `HallspeakAudioAppDelegate.swift` installs it in `subscriberDidRegister`, registered as an `appDelegateSubscribers` entry in `expo-module.config.json`. `react-native-webrtc` reads the option once, when its module loads, so it has to be set before any app code runs. It is set by key-value coding on the class looked up by name, so the module needs no pod dependency on `react-native-webrtc`.
- The session is `.playback`, mode default, activated explicitly by `HallspeakAudioModule`.

## Interruptions
An implementation of `RTCAudioDevice` owns the session, so it also owns interruptions. libwebrtc still believes it is playing after another app takes the session, and never asks to start again.

- On `.began` the device marks itself stopped and calls `notifyAudioOutputInterrupted`. The module emits `onRemotePause`, so the screen shows Play rather than Pause over silence, matching Android's focus loss.
- On `.ended` with `.shouldResume` (a call ending) the module emits `onRemotePlay`.
- `setPlaybackState(true)` reactivates the session and calls `PlaybackAudioDevice.resume()`, which restarts the unit on the audio device module's thread.
- Deactivating the session also stops the unit without telling libwebrtc, so `deactivate` calls `PlaybackAudioDevice.suspend()` first. Without it the unit stays marked as running, `resume()` does nothing, and the next play is silent for as long as any stream is still open.
- When headphones are removed, iOS pauses the now-playing app through the remote command center, like any media app.

## Prevention
- Never return to the built-in device to "simplify": every symptom above comes back with `playAndRecord`.
- Keep the category `.playback`. Nothing else may set a category.
- `react-native-webrtc`'s config plugin still writes `NSMicrophoneUsageDescription`. It is now unused, because the listener never opens the microphone, so `microphonePermission: false` on `expo-camera` deletes it. `expo-camera` must stay listed before the WebRTC plugin, or the string comes back.
- A speaker studio on mobile needs capture, which this device does not provide. It needs its own recording path, not a revert.
- Verify audio-session changes on a physical device. Earbuds, lock-screen controls and an interruption by another app are the checks that caught the regressions here.

## Related Issues
- `docs/solutions/integration-issues/play-react-native-webrtc-remote-audio-on-androids-media-stream.md`: the Android counterpart, which reaches the media stream by injecting attributes into the Java audio device module.
