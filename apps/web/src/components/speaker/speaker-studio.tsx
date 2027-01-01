import type {
  AiTextState,
  AnchoredListenerPoint,
  AnchoredResolution,
  AnchoredRow,
} from '@hallspeak/client-core/channel';
import { type ChannelStatusEntry, rollbackMutedAfterFailure } from '@hallspeak/client-core/channel';
import { isAudioConnected, isLinkUp, useLinkState } from '@hallspeak/client-core/media';
import type { AnchoredHandover, SocketClient, SocketStatus } from '@hallspeak/client-core/socket';
import type { components } from '@hallspeak/contract/openapi';
import type { AiTextStatus, StudioSettings } from '@hallspeak/contract/socket';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SpeakerDisplaced } from '@/components/speaker/speaker-displaced';
import { SpeakerHandedOver } from '@/components/speaker/speaker-handed-over';
import { SpeakerOnAir } from '@/components/speaker/speaker-on-air';
import { SpeakerPreflight } from '@/components/speaker/speaker-preflight';
import { readAiTextPanelOn, writeAiTextPanelOn } from '@/lib/ai-text-preference';
import { levelStatus, meterLevel, rms } from '@/lib/audio/level';
import { useAudioPreferences } from '@/lib/audio/use-audio-preferences';
import { useMicCapture } from '@/lib/audio/use-mic-capture';
import type { BroadcastFailure } from '@/lib/broadcast-failure-copy';
import { logError } from '@/lib/log';
import { isSuperseded } from '@/lib/media/superseded';
import { useMedia } from '@/lib/media/use-media';
import { guestAccess } from '@/lib/studio-access';
import {
  type BroadcastEnd,
  broadcastState,
  hasLostClaim,
  isClaimMoved,
  isHandedOver,
  isHandingOver,
  LINK_DROP_GRACE_MS,
  listenTarget,
  onReconnect,
  preflightAction,
  producerDrop,
  studioMediaHealth,
  studioMute,
} from './speaker-studio-state';

type PublicChannel = components['schemas']['PublicChannel'];

// The go-live gate is a one-way latch, not a meter, so it polls rather than reading per frame.
const SIGNAL_POLL_MS = 200;

/**
 * On air means a producer exists and its audio path is connected, never that the button was
 * pressed: the server accepts a producer before any audio can reach it.
 */
export function SpeakerStudio({
  eventName,
  pin,
  channel,
  speakerCode,
  listeners,
  listenerHistory,
  reports,
  reportResolution,
  reportsKnown,
  socket,
  status,
  hasConnected,
  channelStatus,
  handover,
  handoverKnown,
  onRequestHandover,
  onCancelHandover,
  onConfirmHandover,
  onTakeOver,
  settings,
  aiTextStatus,
  aiText,
  onShowAiTextPanel,
}: {
  eventName: string;
  pin: string;
  channel: PublicChannel;
  speakerCode: string;
  /** Guests currently receiving this channel's audio; undefined while no current report exists. */
  listeners: number | undefined;
  /** This channel's recent counts, or undefined while none has been sent to this studio. */
  listenerHistory: AnchoredListenerPoint[] | undefined;
  reports: AnchoredRow[];
  reportResolution: AnchoredResolution | null;
  /** False until the connect-time tally lands; the panel withholds rather than claiming. */
  reportsKnown: boolean;
  socket: SocketClient | null;
  status: SocketStatus;
  hasConnected: boolean;
  /** Current Socket.IO snapshot; REST deliberately carries liveness only. */
  channelStatus: ChannelStatusEntry | undefined;
  /** This channel's handover snapshot, seen from this studio. */
  handover: AnchoredHandover | undefined;
  /** False until the connect-time snapshot lands; the screen withholds rather than guessing. */
  handoverKnown: boolean;
  onRequestHandover: () => Promise<void>;
  onCancelHandover: () => Promise<void>;
  onConfirmHandover: () => Promise<void>;
  onTakeOver: () => Promise<void>;
  /** Null until the server has sent them. */
  settings: StudioSettings | null;
  aiTextStatus: AiTextStatus | null;
  aiText: AiTextState;
  onShowAiTextPanel: (on: boolean) => Promise<void>;
}) {
  const [goLivePressed, setGoLivePressed] = useState(false);
  // Used before the first server snapshot and while recovering from a rejected control.
  const [localMuted, setLocalMuted] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [displaced, setDisplaced] = useState(false);
  const [lastEnd, setLastEnd] = useState<BroadcastEnd | null>(null);
  const [failure, setFailure] = useState<BroadcastFailure | null>(null);
  const [settledProducerId, setSettledProducerId] = useState<string | null>(null);
  const [pendingMutes, setPendingMutes] = useState(0);
  // This studio's own confirm or forced departure, covering the gap before the server
  // answers; the snapshot takes over as soon as one arrives.
  const [confirmedHandover, setConfirmedHandover] = useState(false);
  const [handedOver, setHandedOver] = useState(false);
  const [handoverBusy, setHandoverBusy] = useState(false);
  const [handoverFailed, setHandoverFailed] = useState(false);
  // Latest state applied to the local producer. Unlike the server snapshot, this updates
  // synchronously when the interpreter clicks, so a drop cannot record the previous state.
  const effectiveMutedRef = useRef(false);

  const setEffectiveMuted = useCallback((muted: boolean) => {
    effectiveMutedRef.current = muted;
    setLocalMuted(muted);
  }, []);

  const { preferences, setPreferences } = useAudioPreferences();
  const mic = useMicCapture(preferences, !handedOver);
  const media = useMedia(socket);
  const hasProducer = media.state.producerId !== null;
  const link = useLinkState({
    socketStatus: status,
    hasConnected,
    mediaHealth: studioMediaHealth(media.health, hasProducer),
    stats: media.stats,
    // True from the press onwards: the studio only shows the line once it is broadcasting.
    mediaWanted: goLivePressed || hasProducer,
  });
  const channelStatusRef = useRef(channelStatus);
  channelStatusRef.current = channelStatus;
  const mediaStateRef = useRef(media.state);
  mediaStateRef.current = media.state;

  const linkUp = isLinkUp(link);
  const mute = studioMute({
    linkUp,
    producerId: media.state.producerId,
    settledProducerId,
    channelStatus,
    localMuted,
    requestPending: pendingMutes > 0,
  });
  const isMuted = mute.muted;
  const handingOver = isHandingOver({
    handoverKnown,
    handover,
    confirmed: confirmedHandover,
  });
  const state = broadcastState({
    goLivePressed,
    hasProducer,
    isMuted,
    handingOver,
    handedOver,
    displaced,
  });

  const outputTrack = mic.outputTrack;
  // Destructured, not the whole hook result: `media` is a fresh object every render, so
  // closing over it would churn this callback's identity and re-fire the effect below on
  // every render rather than when its guards actually change.
  const {
    prepareSend,
    startProducing,
    replaceProducerTrack,
    abandonProducer,
    setProducerPaused,
    setLocalProducerPaused,
  } = media;
  // What the producer is currently transmitting, so a capture rebuild is detectable.
  const producedTrack = useRef<MediaStreamTrack | null>(null);

  /**
   * Where a studio lands when the claim has moved rather than when the broadcast ended:
   * the successor owns the Producer by then, so it is dropped locally and never closed
   * server-side, and the screen goes back to pre-flight instead of the terminal one.
   */
  const returnToPreflight = useCallback(() => {
    abandonProducer();
    producedTrack.current = null;
    setGoLivePressed(false);
    setConfirmedHandover(false);
    setHandoverFailed(false);
    setEffectiveMuted(false);
    setStartedAt(null);
    setLastEnd(null);
  }, [abandonProducer, setEffectiveMuted]);

  /** Resolves to whether a producer is open, so a failed restart can be told from a done one. */
  const produce = useCallback(async (): Promise<boolean> => {
    if (!outputTrack) {
      return false;
    }
    try {
      const producer = await startProducing(
        channel.slug,
        outputTrack,
        () => effectiveMutedRef.current,
      );
      // An already open producer may carry an earlier track than the one asked for.
      producedTrack.current = producer.track;
      return !producer.closed;
    } catch (cause) {
      // The channel moved on while this was in flight, so there is nothing to retry here.
      if (isClaimMoved(cause)) {
        returnToPreflight();
        return false;
      }
      // A reset landed mid-negotiation; its own renegotiation takes over from here.
      if (!isSuperseded(cause)) {
        logError('media: could not go live', cause);
        // Recorded so that a first start is tried again like a restart. An end already recorded
        // stands, so a deliberate one is never overruled.
        setLastEnd(
          (previous) => previous ?? { reason: 'dropped', muted: effectiveMutedRef.current },
        );
      }
      return false;
    }
  }, [startProducing, outputTrack, channel.slug, returnToPreflight]);

  // With no producer to pause, the track carries the mute, so a press takes effect at once and
  // a microphone opened in between cannot arrive unmuted.
  useEffect(() => {
    if (!hasProducer && outputTrack) {
      outputTrack.enabled = !localMuted;
    }
  }, [hasProducer, outputTrack, localMuted]);

  const updateDropMute = useCallback((muted: boolean) => {
    setLastEnd((previous) => (previous?.reason === 'dropped' ? { ...previous, muted } : previous));
  }, []);

  const sendMute = useCallback(
    (muted: boolean) => {
      const requestRevision = channelStatusRef.current?.revision ?? 0;
      const { generation, producerId } = mediaStateRef.current;
      setPendingMutes((count) => count + 1);
      const request = setProducerPaused(muted).catch((cause) => {
        // An incoming interpreter's mute is refused until the claim moves. It holds locally,
        // and is sent again once the channel names this producer. Without a socket the request
        // only timed out, and the restart after the reconnect carries the state.
        if (isClaimMoved(cause) || !socket?.connected) {
          return;
        }
        const status = channelStatusRef.current;
        const rollbackMuted = rollbackMutedAfterFailure({
          requestRevision,
          current: status?.producerId === producerId ? status : undefined,
        });
        if (!setLocalProducerPaused(rollbackMuted, { generation, producerId })) {
          return;
        }
        setEffectiveMuted(rollbackMuted);
        updateDropMute(rollbackMuted);
        logError('media: could not change mute', cause);
      });
      void request.finally(() => setPendingMutes((count) => count - 1));
    },
    [socket, setProducerPaused, setLocalProducerPaused, setEffectiveMuted, updateDropMute],
  );

  const ownProducerId = media.state.producerId;
  useEffect(() => {
    if (mute.settles) {
      setSettledProducerId(ownProducerId);
    }
  }, [mute.settles, ownProducerId]);
  useEffect(() => {
    if (mute.resend) {
      sendMute(effectiveMutedRef.current);
    }
  }, [mute.resend, sendMute]);

  /**
   * Anything that re-opens the microphone rebuilds the capture graph and closes the
   * AudioContext the previous track belonged to. Left alone, the producer keeps that dead
   * track and the channel stays live while transmitting silence — so the new track is
   * swapped in. Covers a deliberate device change, an unplugged microphone falling back to
   * the default, and a noise-suppression, auto-gain or echo-cancellation toggle, which the
   * browser will only honour on a fresh `getUserMedia`.
   */
  useEffect(() => {
    if (!hasProducer || !outputTrack) {
      return;
    }
    if (producedTrack.current === outputTrack) {
      return;
    }

    producedTrack.current = outputTrack;
    void replaceProducerTrack(outputTrack).catch((cause) => {
      logError('media: could not switch microphone', cause);
    });
  }, [hasProducer, outputTrack, replaceProducerTrack]);

  /**
   * The server ends a session by disconnecting it, and Socket.IO does not reconnect after
   * one. Reaching this means the channel is no longer ours — another device took the
   * speaker link, or the code behind it was regenerated.
   */
  useEffect(() => {
    if (!socket) {
      return;
    }
    const onDisconnect = (reason: string) => {
      if (reason === 'io server disconnect') {
        setDisplaced(true);
      }
    };
    socket.on('disconnect', onDisconnect);
    return () => {
      socket.off('disconnect', onDisconnect);
    };
  }, [socket]);

  const { stopProducing } = media;
  const endBroadcast = useCallback(
    (reason: BroadcastEnd) => {
      setLastEnd(reason);
      setGoLivePressed(false);
      setEffectiveMuted(false);
      setStartedAt(null);
      void stopProducing().catch(() => {
        // The producer is closed locally either way; the server drops it with the socket.
      });
    },
    [setEffectiveMuted, stopProducing],
  );

  const audioConnected = isAudioConnected(link);
  const failureRef = useRef<BroadcastFailure>({ audioHadConnected: false, socketConnected: false });
  useEffect(() => {
    failureRef.current = {
      audioHadConnected: goLivePressed && (failureRef.current.audioHadConnected || audioConnected),
      socketConnected: status === 'connected',
    };
  }, [goLivePressed, audioConnected, status]);

  /**
   * A broadcast without connected audio for the whole grace window is off air, not a longer
   * wait: the studio returns to pre-flight and says why. Timed on the audio rather than on
   * `linkUp`, which a transport rebuild turns true for a moment every time.
   */
  useEffect(() => {
    if (!goLivePressed || audioConnected || displaced) {
      return;
    }
    const timer = setTimeout(() => {
      setFailure(failureRef.current);
      endBroadcast({ reason: 'deliberate' });
    }, LINK_DROP_GRACE_MS);
    return () => clearTimeout(timer);
  }, [goLivePressed, audioConnected, displaced, endBroadcast]);

  const goLivePressedRef = useRef(goLivePressed);
  goLivePressedRef.current = goLivePressed;

  /**
   * A reset takes the producer without taking the socket, so the drop below never sees a
   * `lost` status and the broadcast would sit silent until somebody pressed Go live again.
   * Recording it here is what makes `media:reset` recoverable rather than terminal — which
   * is the whole reason the server prefers it to a disconnect.
   */
  useEffect(() => {
    if (!socket) {
      return;
    }
    const onReset = () => {
      if (!goLivePressedRef.current) {
        return;
      }
      setLastEnd((previous) => previous ?? { reason: 'dropped', muted: effectiveMutedRef.current });
    };
    socket.on('media:reset', onReset);
    return () => {
      socket.off('media:reset', onReset);
    };
  }, [socket]);

  // Records the effective mute state before reset, so reconnect restores the same state.
  const wasConnected = useRef(false);
  useEffect(() => {
    if (status === 'connected') {
      wasConnected.current = true;
      return;
    }
    if (status === 'lost' && wasConnected.current && goLivePressed && lastEnd === null) {
      setLastEnd({ reason: 'dropped', muted: effectiveMutedRef.current });
    }
  }, [status, goLivePressed, lastEnd]);

  const hadProducer = useRef(false);
  useEffect(() => {
    const drop = producerDrop({
      hadProducer: hadProducer.current,
      hasProducer,
      goLivePressed,
      lastEnd,
      displaced,
      muted: effectiveMutedRef.current,
    });
    hadProducer.current = hasProducer;
    if (drop) {
      setLastEnd(drop);
    }
  }, [hasProducer, goLivePressed, lastEnd, displaced]);

  /**
   * After an involuntary drop the client rebuilds and re-produces in the same mute state.
   * After a deliberate end it does nothing — a broadcast somebody chose to stop must not
   * restart itself because the Wi-Fi blinked. A granted handover arrives here too: the
   * server hands this studio the channel and the same path puts it on air.
   *
   * A restart that failed leaves its drop recorded, and each transport rebuilt after it moves
   * the generation, which is what runs this again.
   */
  const { generation } = media.state;
  // biome-ignore lint/correctness/useExhaustiveDependencies: nothing reads `generation` on purpose, as above
  useEffect(() => {
    if (status !== 'connected' || hasProducer || !outputTrack) {
      return;
    }
    const action = onReconnect({
      goLivePressed,
      lastEnd,
      displaced,
      handoverKnown,
      handover,
    });
    if (action.type === 'to-pre-flight') {
      returnToPreflight();
      return;
    }
    if (action.type !== 're-produce') {
      return;
    }

    // A grant reaches a studio that never pressed anything, so what a press does happens here,
    // and only on the first run: a later one would close the transport this one is opening.
    if (!goLivePressed) {
      prepareSend();
      setEffectiveMuted(action.paused);
      setLastEnd(null);
      setFailure(null);
      setGoLivePressed(true);
      setStartedAt(Date.now());
    }

    void produce().then((opened) => {
      if (opened) {
        setLastEnd(null);
      }
    });
  }, [
    status,
    hasProducer,
    outputTrack,
    goLivePressed,
    lastEnd,
    displaced,
    handoverKnown,
    handover,
    generation,
    produce,
    prepareSend,
    returnToPreflight,
    setEffectiveMuted,
  ]);

  const heldClaim = useRef(false);
  useEffect(() => {
    heldClaim.current =
      goLivePressed && (heldClaim.current || (handoverKnown && handover?.holder === 'self'));
  }, [goLivePressed, handoverKnown, handover]);

  /**
   * The swap is finished: the claim sits with another studio, so whatever this one still
   * holds locally is stale. Covers the confirmed and the forced handover alike, and any
   * other way the channel changed hands while this studio was on air.
   */
  useEffect(() => {
    const claim = { goLivePressed, displaced, handoverKnown, handover };
    if (!hasLostClaim(claim)) {
      return;
    }
    setHandedOver(isHandedOver({ ...claim, heldClaim: heldClaim.current }));
    returnToPreflight();
  }, [goLivePressed, displaced, handoverKnown, handover, returnToPreflight]);
  // Never cleared: the button must not flicker back to disabled during a pause between words.
  const [heardSomething, setHeardSomething] = useState(false);

  useEffect(() => {
    const analyser = mic.analyser;
    if (!analyser || heardSomething) {
      return;
    }

    const frame = new Float32Array(analyser.fftSize);
    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(frame);
      if (levelStatus(meterLevel(rms(frame))) !== 'quiet') {
        setHeardSomething(true);
      }
    }, SIGNAL_POLL_MS);

    return () => clearInterval(timer);
  }, [mic.analyser, heardSomething]);

  // A suspended AudioContext reports a flat line, so `heardSomething` never latches and Go
  // live stays disabled. Go live is the one control that cannot be the resuming gesture.
  const { suspended, resume } = mic;
  useEffect(() => {
    if (!suspended) {
      return;
    }

    window.addEventListener('pointerdown', resume);
    window.addEventListener('keydown', resume);
    return () => {
      window.removeEventListener('pointerdown', resume);
      window.removeEventListener('keydown', resume);
    };
  }, [suspended, resume]);

  /**
   * A refusal is reported and then forgotten: every code the server can answer with means
   * the channel moved on, and the next snapshot is what puts the screen right.
   */
  const runHandover = (call: () => Promise<void>) => {
    setHandoverBusy(true);
    setHandoverFailed(false);
    void call()
      .catch((cause) => {
        setHandoverFailed(true);
        setConfirmedHandover(false);
        logError('handover: refused', cause);
      })
      .finally(() => setHandoverBusy(false));
  };

  const [aiTextOn, setAiTextOn] = useState(readAiTextPanelOn);

  // The server forgets the choice with the socket, so every connection is told again.
  useEffect(() => {
    if (!goLivePressed || status !== 'connected') {
      return;
    }
    onShowAiTextPanel(aiTextOn).catch((cause) => {
      logError('ai-text: could not switch the panel', cause);
    });
  }, [goLivePressed, status, aiTextOn, onShowAiTextPanel]);

  const guests = guestAccess(settings);

  if (state === 'displaced') {
    return <SpeakerDisplaced channelName={channel.name} />;
  }

  if (state === 'handed-over') {
    return (
      <SpeakerHandedOver
        eventName={eventName}
        pin={pin}
        channelName={channel.name}
        listen={listenTarget(guests, pin, channel.slug)}
        onGetReady={() => setHandedOver(false)}
      />
    );
  }

  if (goLivePressed) {
    return (
      <SpeakerOnAir
        channel={channel}
        eventName={eventName}
        pin={pin}
        mic={mic}
        // The channel's own clock, not this studio's: an interpreter taking over continues
        // the broadcast rather than starting a second one. The local press covers only the
        // gap before the first snapshot.
        startedAt={handover?.onAirStartedAt ?? startedAt}
        guests={guests}
        aiTextPanel={
          settings?.aiText
            ? {
                setup: settings.aiText,
                on: aiTextOn,
                onSwitch: (on) => {
                  setAiTextOn(on);
                  writeAiTextPanelOn(on);
                },
                status: aiTextStatus,
                text: aiText,
              }
            : null
        }
        listeners={listeners}
        listenerHistory={listenerHistory}
        reports={reports}
        reportResolution={reportResolution}
        reportsKnown={reportsKnown}
        state={state}
        muted={isMuted}
        link={link}
        handoverPending={handoverKnown && handover?.role === 'live' && handover.pending}
        handoverExpiresAt={handover?.expiresAt ?? null}
        handoverBusy={handoverBusy}
        handoverFailed={handoverFailed}
        onHandOver={() => {
          setConfirmedHandover(true);
          runHandover(onConfirmHandover);
        }}
        onToggleMute={() => {
          const next = !isMuted;
          setEffectiveMuted(next);
          updateDropMute(next);
          sendMute(next);
        }}
        // Recorded before the close, so the reconnect effect cannot read it as a drop.
        onEnd={() => endBroadcast({ reason: 'deliberate' })}
        preferences={preferences}
        onPreferencesChange={setPreferences}
      />
    );
  }

  const canGoLive = mic.deviceId !== null && heardSomething && mic.outputTrack !== null;

  return (
    <SpeakerPreflight
      action={preflightAction({ linkUp, handoverKnown, handover })}
      handoverBusy={handoverBusy}
      handoverFailed={handoverFailed}
      onRequestHandover={() => {
        setFailure(null);
        runHandover(onRequestHandover);
      }}
      onCancelHandover={() => runHandover(onCancelHandover)}
      onTakeOver={() => runHandover(onTakeOver)}
      eventName={eventName}
      pin={pin}
      channel={channel}
      speakerCode={speakerCode}
      guests={guests}
      mic={mic}
      preferences={preferences}
      onPreferencesChange={setPreferences}
      canGoLive={canGoLive}
      onGoLive={() => {
        prepareSend();
        setEffectiveMuted(false);
        setGoLivePressed(true);
        setLastEnd(null);
        setFailure(null);
        setStartedAt(Date.now());
        void produce();
      }}
      link={link}
      failure={failure}
    />
  );
}
