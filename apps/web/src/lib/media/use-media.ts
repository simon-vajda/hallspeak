import type { MediaHealth } from '@hallspeak/client-core/media';
import {
  afterConnect,
  beginRebuild,
  canRollbackProducerControl,
  consumerClosed,
  consumerOpened,
  iceRecoveryDelay,
  iceRecoveryStep,
  initialMediaState,
  isCurrent,
  type MediaState,
  type MediaStats,
  type ProducerControlIdentity,
  producerClosed,
  producerOpened,
  type StatsSample,
  signalling,
  summarise,
  type TransportConnectionState,
  type TransportDirection,
  transportOpened,
} from '@hallspeak/client-core/media';
import type { SocketClient } from '@hallspeak/client-core/socket';
import type { types } from 'mediasoup-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { logError } from '@/lib/log';
import { createConsumerRequests } from './consumer-requests';
import { loadDevice } from './device';
import { logIceRecovery, reportTransportPath, watchConsumerTrack } from './diagnostics';
import { isSuperseded, SUPERSEDED } from './superseded';
import { openTransport } from './transport';

interface Session {
  device: types.Device;
  iceServers: RTCIceServer[];
  transports: Partial<Record<TransportDirection, types.Transport>>;
  producer?: types.Producer;
  consumers: Map<string, types.Consumer>;
  /**
   * Everything below is an in-flight guard. Each of these spans a round trip, and an
   * effect can re-enter during it — so without them two callers both see "nothing yet"
   * and both allocate, and the loser is a resource nothing can name again.
   */
  pendingTransports: Partial<Record<TransportDirection, Promise<types.Transport>>>;
  pendingIceRestarts: Partial<Record<TransportDirection, Promise<void>>>;
  /**
   * Per direction rather than per transport, and cleared only by a transport reaching
   * connected: a rebuild hands the direction a brand new transport, so a per-transport
   * count would restart the ladder every time and rebuild forever.
   */
  iceRecoveryAttempts: Partial<Record<TransportDirection, number>>;
  iceRecoveryTimers: Partial<Record<TransportDirection, ReturnType<typeof setTimeout>>>;
  /**
   * Whether this direction has ever reached connected, for the same reason the attempt
   * count lives here: a rebuilt transport has no first gather to protect, and reading the
   * fact off the transport would hand every rebuild the long first-gather deadline.
   */
  iceConnectedOnce: Partial<Record<TransportDirection, boolean>>;
  /**
   * Bumped when the send direction is discarded for a fresh Go live. A recovery already under
   * way for the discarded transport compares it after every await, and stops.
   */
  sendEpoch: number;
}

interface ProduceRequest {
  /** The broadcast it was for has ended, so a producer it still opens must not be adopted. */
  withdrawn: boolean;
  promise: Promise<types.Producer> | null;
}

/**
 * The shell around the browser APIs. Every decision it makes comes from `media-state.ts`;
 * what lives here is the calls that need a real `RTCPeerConnection` and cannot be tested
 * without one.
 *
 * One session per socket connection. `connect` discards it wholesale rather than
 * reconciling — the server persists nothing, so a reconnection and a server restart are
 * the same event from here, and one path serves both.
 */
export function useMedia(socket: SocketClient | null) {
  const [state, setState] = useState<MediaState>(initialMediaState);
  /**
   * The Producer each open consumer receives, by slug. Held beside the consumer ids rather
   * than inside `MediaState` because it is the listener's half alone: it is what lets a
   * Producer replaced mid-broadcast be told apart from the one already playing.
   */
  const [consumedProducers, setConsumedProducers] = useState<Record<string, string>>({});
  const [health, setHealth] = useState<MediaHealth>('idle');
  const [reconnectRecommended, setReconnectRecommended] = useState(false);
  const [stats, setStats] = useState<MediaStats | null>(null);
  // The counters are cumulative, so the grade is a delta against the previous sample.
  const previousSample = useRef<StatsSample | null>(null);
  const session = useRef<Session | null>(null);
  const pendingSession = useRef<Promise<Session> | null>(null);
  const pendingProducer = useRef<ProduceRequest | null>(null);
  // Held on the hook rather than on the session, because the first play of an event is
  // requested, and can be withdrawn, before any session exists.
  const [consumerRequests] = useState(() => createConsumerRequests<MediaStreamTrack>());
  const stateRef = useRef(state);
  stateRef.current = state;

  const withdrawProduce = useCallback(() => {
    if (pendingProducer.current) {
      pendingProducer.current.withdrawn = true;
      pendingProducer.current = null;
    }
  }, []);

  const releaseSession = useCallback(() => {
    const current = session.current;
    session.current = null;
    pendingSession.current = null;
    withdrawProduce();
    consumerRequests.clear();
    if (!current) {
      return;
    }
    // One release path, as on the capture side: a partial teardown leaks a transport
    // nothing will ever name again.
    for (const consumer of current.consumers.values()) {
      consumer.close();
    }
    for (const timer of Object.values(current.iceRecoveryTimers)) {
      clearTimeout(timer);
    }
    current.producer?.close();
    for (const transport of Object.values(current.transports)) {
      transport?.close();
    }
  }, [consumerRequests, withdrawProduce]);

  useEffect(() => {
    if (!socket) {
      return;
    }

    const reset = () => {
      releaseSession();
      setState(afterConnect);
      setConsumedProducers({});
      setHealth('connecting');
      setReconnectRecommended(false);
      previousSample.current = null;
    };

    socket.on('connect', reset);
    socket.on('media:reset', reset);

    return () => {
      socket.off('connect', reset);
      socket.off('media:reset', reset);
      releaseSession();
      setState(initialMediaState);
      setConsumedProducers({});
      setHealth('idle');
      setReconnectRecommended(false);
      setStats(null);
    };
  }, [socket, releaseSession]);

  const receivingSlug = Object.keys(state.consumers)[0] ?? null;

  /**
   * Polled rather than pushed: WebRTC has no event for "the line got worse", and the
   * figures are cumulative anyway, so a sample on an interval is the shape they come in.
   *
   * A listener's figures come from the consumer rather than the transport, which outlives any
   * one channel. Keyed by channel rather than by consumer, so a producer swapped mid-broadcast
   * keeps the grade on screen.
   */
  useEffect(() => {
    if (receivingSlug === null && state.sendTransportId === null) {
      return;
    }

    let stopped = false;
    const sample = async () => {
      const active = session.current;
      const source =
        receivingSlug === null ? active?.transports.send : active?.consumers.get(receivingSlug);
      if (!source || source.closed) {
        return;
      }
      // A paused producer sends nothing, so the remote report's loss fraction describes the
      // mute rather than the line — and that report is used directly, not differenced, so
      // clearing the sample history cannot undo it. Hold the last grade instead of grading
      // the interpreter's own silence as a degraded connection.
      if (active?.producer?.paused) {
        return;
      }

      const report = await source.getStats().catch(() => null);
      if (!report || stopped || source.closed) {
        return;
      }

      for (const entry of report.values()) {
        // Inbound for a listener, remote-inbound for a speaker. They do NOT carry the same
        // fields: the remote report has no packet count and gives `fractionLost` instead.
        if (entry.type === 'inbound-rtp' || entry.type === 'remote-inbound-rtp') {
          const current = entry as StatsSample;
          const summary = summarise(current, previousSample.current ?? undefined);
          previousSample.current = current;
          if (summary) {
            setStats(summary);
          }
          return;
        }
      }
    };

    void sample();
    const timer = setInterval(() => void sample(), STATS_POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
      setStats(null);
      previousSample.current = null;
    };
  }, [receivingSlug, state.sendTransportId]);

  const ensureSession = useCallback(async (): Promise<Session> => {
    if (session.current) {
      return session.current;
    }
    if (pendingSession.current) {
      return pendingSession.current;
    }
    if (!socket) {
      throw new Error('No socket.');
    }

    const loading = loadDevice(signalling(socket))
      .then(({ device, iceServers }) => {
        const created: Session = {
          device,
          iceServers,
          transports: {},
          consumers: new Map(),
          pendingTransports: {},
          pendingIceRestarts: {},
          iceRecoveryAttempts: {},
          iceRecoveryTimers: {},
          iceConnectedOnce: {},
          sendEpoch: 0,
        };
        session.current = created;
        setState((prev) => ({ ...prev, deviceLoaded: true }));
        return created;
      })
      .finally(() => {
        pendingSession.current = null;
      });

    pendingSession.current = loading;
    return loading;
  }, [socket]);

  const ensureTransport = useCallback(
    async (direction: TransportDirection, slug?: string): Promise<types.Transport> => {
      const active = await ensureSession();
      const existing = active.transports[direction];
      if (existing && !existing.closed) {
        return existing;
      }

      const inFlight = active.pendingTransports[direction];
      if (inFlight) {
        return inFlight;
      }

      if (!socket) {
        throw new Error('No socket.');
      }
      const generation = stateRef.current.generation;
      const opening = openTransport({
        api: signalling(socket),
        device: active.device,
        direction,
        iceServers: active.iceServers,
        slug,
        onCandidateAddressFamilyMismatch:
          direction === 'recv'
            ? () => {
                if (session.current === active) {
                  setReconnectRecommended(true);
                }
              }
            : undefined,
      });
      // Cleared where the transport is adopted, never on settle: between `openTransport`
      // resolving and `transports[direction]` being written, a concurrent caller would
      // otherwise find neither the pending promise nor the transport and ask the server
      // for a second one, which its one-per-direction cap refuses as `transport_exists`.
      active.pendingTransports[direction] = opening.catch((cause) => {
        delete active.pendingTransports[direction];
        throw cause;
      });
      const transport = await opening;

      // A connect that landed while this was in flight already voided it. Adopting the
      // answer now would hand back a transport the server no longer knows about.
      if (!isCurrent(stateRef.current, generation) || session.current !== active) {
        delete active.pendingTransports[direction];
        transport.close();
        // The same socket still holds it on the server, which permits one transport per
        // direction and would refuse the next create.
        if (session.current === active) {
          void signalling(socket)
            .closeTransport(transport.id)
            .catch(() => {});
        }
        throw new Error(SUPERSEDED);
      }

      const epoch = active.sendEpoch;
      const isDiscarded = () =>
        session.current !== active || (direction === 'send' && active.sendEpoch !== epoch);
      let gaveUp = false;

      /**
       * A restart re-gathers on the peer connection this transport already owns. When that
       * connection is the problem, only replacing it helps — so the transport is dropped
       * on both sides and the effects that wanted media open a fresh one.
       */
      const rebuild = async (): Promise<void> => {
        logIceRecovery(direction, `still ${transport.connectionState} — rebuilding the transport`);
        transport.close();
        if (active.transports[direction] === transport) {
          delete active.transports[direction];
        }
        if (direction === 'send') {
          active.producer = undefined;
        } else {
          active.consumers.clear();
          // A consume in flight belongs to the transport just closed. Left in place, the request
          // made for the replacement would join it and fail with it.
          consumerRequests.clear();
        }
        try {
          // Before the state that re-opens it, not after: the server permits one transport
          // per direction, so an effect reaching `createTransport` while it still holds this
          // one is refused with `transport_exists` and the rebuild dies there.
          await signalling(socket).closeTransport(transport.id);
        } catch (cause) {
          // The local transport is already closed, so a direction left holding its id here
          // would never reopen and never reach `failed` — no replacement, and no Reconnect
          // offered either. A refused `createTransport` is at least loud and retryable, and
          // a socket that never comes back voids this state wholesale on its next connect.
          logError('media: could not release the transport server-side', cause);
        }
        // Whatever replaced this direction in the meantime owns its state now.
        if (isDiscarded()) {
          return;
        }
        // Renegotiating, not in trouble. Left at `trouble` the link reads as down, `online`
        // is false, and the effects that would open the replacement decline to — the
        // rebuild would tear the transport down and nothing would ever ask for another.
        setHealth('connecting');
        setState((prev) => beginRebuild(prev, direction));
        if (direction === 'recv') {
          setConsumedProducers({});
        }
      };

      const armIceRecovery = (next: TransportConnectionState): void => {
        const armed = active.iceRecoveryTimers[direction];
        if (armed !== undefined) {
          clearTimeout(armed);
          delete active.iceRecoveryTimers[direction];
        }
        if (session.current !== active || transport.closed) {
          return;
        }
        const attempts = active.iceRecoveryAttempts[direction] ?? 0;
        const connectedOnce = active.iceConnectedOnce[direction] ?? false;
        const delay = iceRecoveryDelay(next, attempts, connectedOnce);
        if (delay === null) {
          if (next === 'connected') {
            // The path this direction was fighting for is up; a later handoff starts over.
            active.iceRecoveryAttempts[direction] = 0;
            active.iceConnectedOnce[direction] = true;
            setHealth('connected');
            setReconnectRecommended(false);
            return;
          }
          if (iceRecoveryStep(attempts, next) === 'give-up') {
            setHealth('failed');
          } else {
            setHealth('trouble');
          }
          if (iceRecoveryStep(attempts, next) === 'give-up' && !gaveUp) {
            gaveUp = true;
            logIceRecovery(
              direction,
              `gave up after ${attempts} recovery attempts, still ${next}. ` +
                'Neither a restart nor a rebuild found a candidate the browser and the ' +
                'server can pair — an address family or a port neither side shares.',
            );
          }
          return;
        }

        if (active.pendingIceRestarts[direction]) {
          setHealth('trouble');
          return;
        }
        setHealth(next === 'failed' || attempts > 0 ? 'trouble' : 'connecting');

        active.iceRecoveryTimers[direction] = setTimeout(() => {
          delete active.iceRecoveryTimers[direction];
          if (session.current !== active || transport.closed) {
            return;
          }

          setHealth('trouble');
          const taken = active.iceRecoveryAttempts[direction] ?? 0;
          const step = iceRecoveryStep(taken, next);
          const attempt = taken + 1;
          active.iceRecoveryAttempts[direction] = attempt;

          const restart = (async () => {
            // Snapshot before either recovery, not after: what ICE was working with is the
            // question, and a fresh attempt has not had time to nominate anything.
            await reportTransportPath(transport, direction);
            if (isDiscarded()) {
              throw new Error(SUPERSEDED);
            }
            if (step === 'rebuild') {
              await rebuild();
              return;
            }
            logIceRecovery(
              direction,
              `stuck in ${transport.connectionState} — restarting ICE (attempt ${attempt})`,
            );
            const { iceParameters } = await signalling(socket).restartIce(transport.id);
            const connectionState = transport.connectionState as TransportConnectionState;
            if (
              session.current !== active ||
              transport.closed ||
              connectionState === 'connected' ||
              connectionState === 'closed'
            ) {
              throw new Error(SUPERSEDED);
            }
            await transport.restartIce({ iceParameters });
            logIceRecovery(
              direction,
              `ICE restart ${attempt} applied, now ${transport.connectionState}`,
            );
          })();
          active.pendingIceRestarts[direction] = restart;
          void restart
            .catch((cause) => {
              if (session.current === active && !transport.closed && !isSuperseded(cause)) {
                logError(`media: could not recover the transport (attempt ${attempt})`, cause);
              }
            })
            .finally(() => {
              if (active.pendingIceRestarts[direction] === restart) {
                delete active.pendingIceRestarts[direction];
              }
              if (session.current === active && !transport.closed) {
                armIceRecovery(transport.connectionState as TransportConnectionState);
              }
            });
        }, delay);
      };

      transport.on('connectionstatechange', armIceRecovery);

      active.transports[direction] = transport;
      delete active.pendingTransports[direction];
      setState((prev) => transportOpened(prev, direction, transport.id));
      armIceRecovery(transport.connectionState as TransportConnectionState);
      return transport;
    },
    [consumerRequests, ensureSession, socket],
  );

  /**
   * Gives a new broadcast a send direction with nothing left over from the last one. Its
   * recovery keeps running after a broadcast ends, so what is held here may be a transport that
   * never connected, or no transport and a ladder already spent. A connected one is reused.
   */
  const prepareSend = useCallback(() => {
    withdrawProduce();
    const active = session.current;
    const transport = active?.transports.send;
    if (transport && !transport.closed && transport.connectionState === 'connected') {
      return;
    }
    setHealth('connecting');
    if (!active) {
      return;
    }

    active.sendEpoch += 1;
    clearTimeout(active.iceRecoveryTimers.send);
    delete active.iceRecoveryTimers.send;
    delete active.pendingIceRestarts.send;
    delete active.iceRecoveryAttempts.send;
    delete active.iceConnectedOnce.send;
    if (!transport) {
      return;
    }

    delete active.transports.send;
    active.producer = undefined;
    transport.close();
    // The generation stays: the produce that follows in this same tick has already read it.
    setState((prev) => ({ ...prev, sendTransportId: null, producerId: null }));
    if (socket) {
      // Not awaited: it reaches the server ahead of the create that follows.
      void signalling(socket)
        .closeTransport(transport.id)
        .catch((cause) => logError('media: could not release the transport server-side', cause));
    }
  }, [socket, withdrawProduce]);

  const startProducing = useCallback(
    async (slug: string, track: MediaStreamTrack, isMuted: () => boolean) => {
      // Held on the hook rather than on the session: the first produce of a page runs before
      // any session exists, so a guard reading one would let a second caller through in
      // exactly the window where it opens the send transport.
      const started = pendingProducer.current?.promise;
      // Re-entering while the first produce is still in flight would close it and start
      // another, which the server broadcasts as the channel going offline and back on.
      if (started) {
        return started;
      }

      const request: ProduceRequest = { withdrawn: false, promise: null };
      const produce = (async () => {
        const transport = await ensureTransport('send', slug);
        const active = session.current;
        if (!active || !socket || request.withdrawn) {
          throw new Error(SUPERSEDED);
        }

        // React can run an effect from a render older than this producer after the pending
        // guard has cleared. Every path that needs a new producer drops the held one first,
        // so an open one is the answer; replacing it would make every listener reconnect.
        if (active.producer && !active.producer.closed) {
          return active.producer;
        }

        // mediasoup-client creates a producer paused when its track is disabled, and an earlier
        // producer paused on this track leaves it so.
        track.enabled = !isMuted();
        let sentPaused = false;
        // mediasoup-client forwards appData to the transport's produce callback, so the mute
        // state is read as the request leaves and the server creates its Producer paused
        // before its opened status is published.
        const producer = await transport.produce({
          track,
          ...PRODUCER_OPTIONS,
          appData: {
            readPaused: () => {
              sentPaused = isMuted();
              return sentPaused;
            },
          },
        });

        if (request.withdrawn || session.current !== active) {
          producer.close();
          if (session.current === active) {
            void signalling(socket)
              .closeProducer(producer.id)
              .catch((cause) => logError('media: could not close an unwanted producer', cause));
          }
          throw new Error(SUPERSEDED);
        }

        active.producer = producer;
        setState((prev) => producerOpened(prev, producer.id));

        // The mute may have changed while the request was in flight.
        const paused = isMuted();
        if (paused) {
          producer.pause();
        } else {
          producer.resume();
        }
        if (paused !== sentPaused) {
          const api = signalling(socket);
          const correction = paused
            ? api.pauseProducer(producer.id)
            : api.resumeProducer(producer.id);
          // Refused while a handover still names the outgoing interpreter; the studio sends its
          // state again once the channel's status names this producer.
          void correction.catch(() => {});
        }
        return producer;
      })();

      request.promise = produce;
      pendingProducer.current = request;
      void produce
        .catch(() => {})
        .finally(() => {
          if (pendingProducer.current === request) {
            pendingProducer.current = null;
          }
        });
      return produce;
    },
    [ensureTransport, socket],
  );

  const stopProducing = useCallback(async () => {
    withdrawProduce();
    const active = session.current;
    const producer = active?.producer;
    if (!active || !producer || !socket) {
      return;
    }
    active.producer = undefined;
    producer.close();
    setState(producerClosed);
    await signalling(socket).closeProducer(producer.id);
  }, [socket, withdrawProduce]);

  /**
   * Drops the local sender without telling the server, for the one case where the Producer
   * is no longer this studio's to close: a completed handover moves the claim, and a
   * `media:close-producer` here would close the channel the successor is already on.
   */
  const abandonProducer = useCallback(() => {
    withdrawProduce();
    const active = session.current;
    const producer = active?.producer;
    if (!active || !producer) {
      return;
    }
    active.producer = undefined;
    producer.close();
    setState(producerClosed);
  }, [withdrawProduce]);

  /**
   * Swaps what the producer transmits without renegotiating. Needed because the capture
   * graph is rebuilt whenever the microphone changes: the old track belongs to an
   * AudioContext that is about to close, and a producer left holding it stays open and
   * transmits nothing — the channel reads live and is silent.
   */
  const replaceProducerTrack = useCallback(async (track: MediaStreamTrack) => {
    const producer = session.current?.producer;
    if (!producer || producer.closed) {
      return;
    }
    // Keeps the producer's paused state, so this cannot unmute anyone behind their back.
    await producer.replaceTrack({ track });
  }, []);

  const setProducerPaused = useCallback(
    async (paused: boolean) => {
      const producer = session.current?.producer;
      if (!producer || !socket) {
        return;
      }
      // Both directions discard the sample history, because differencing across the gap
      // would charge the silence to the line the moment audio came back. The rendered grade
      // is deliberately kept: muting is not a link event, so the last reading is still true
      // until the next poll replaces it, and dropping it flashes the line out of its bars.
      previousSample.current = null;

      const api = signalling(socket);
      if (paused) {
        producer.pause();
        await api.pauseProducer(producer.id);
      } else {
        producer.resume();
        await api.resumeProducer(producer.id);
      }
    },
    [socket],
  );

  const setLocalProducerPaused = useCallback(
    (paused: boolean, request: ProducerControlIdentity): boolean => {
      if (!canRollbackProducerControl(stateRef.current, request)) {
        return false;
      }
      const producer = session.current?.producer;
      if (!producer || producer.id !== request.producerId) {
        return false;
      }
      // History only, for the reason given in `setProducerPaused`.
      previousSample.current = null;
      if (paused && !producer.paused) {
        producer.pause();
      }
      if (!paused && producer.paused) {
        producer.resume();
      }
      return true;
    },
    [],
  );

  /** The negotiation both a first consume and a swap share; the consumer arrives paused. */
  const negotiateConsumer = useCallback(
    async (
      slug: string,
      active: Session,
      transport: types.Transport,
      api: ReturnType<typeof signalling>,
    ): Promise<{ consumer: types.Consumer; producerId: string }> => {
      const params = await api.consume(slug, active.device.rtpCapabilities);
      const consumer = await transport.consume({
        id: params.consumerId,
        producerId: params.producerId,
        kind: params.kind,
        rtpParameters: params.rtpParameters,
      });
      return { consumer, producerId: params.producerId };
    },
    [],
  );

  const startConsuming = useCallback(
    (slug: string): Promise<MediaStreamTrack> =>
      consumerRequests.request(slug, async (request) => {
        const transport = await ensureTransport('recv');
        const active = session.current;
        const stillWanted = () => !request.withdrawn && session.current === active;
        if (!socket || !active) {
          throw new Error(SUPERSEDED);
        }

        // Negotiated even when already withdrawn: a transport connects only on its first
        // consume, and one left unconnected would start ICE recovery with nothing wrong.
        const api = signalling(socket);
        const { consumer, producerId } = await negotiateConsumer(slug, active, transport, api);
        if (!stillWanted()) {
          discardConsumer(consumer, api);
          throw new Error(SUPERSEDED);
        }
        active.consumers.set(slug, consumer);
        setState((prev) => consumerOpened(prev, slug, consumer.id));
        setConsumedProducers((prev) => ({ ...prev, [slug]: producerId }));

        watchConsumerTrack(consumer.track, slug);

        // Resumed only once the track is in hand, per the server creating it paused: RTP
        // arriving before the decoder is ready is the usual cause of artefacts at join.
        await api.resumeConsumer(consumer.id).catch((cause) => {
          // A stop during the resume closes the consumer, and the server then refuses to
          // resume it; that refusal is the stop working, not a failed listen.
          if (stillWanted()) {
            throw cause;
          }
        });
        if (!stillWanted()) {
          discardConsumer(consumer, api);
          throw new Error(SUPERSEDED);
        }
        return consumer.track;
      }),
    [consumerRequests, ensureTransport, negotiateConsumer, socket],
  );

  const stopConsuming = useCallback(
    async (slug: string) => {
      // Before anything else: a negotiation still in flight has no consumer to close yet.
      consumerRequests.withdraw(slug);
      const active = session.current;
      const consumer = active?.consumers.get(slug);
      if (!active || !consumer || !socket) {
        return;
      }
      active.consumers.delete(slug);
      consumer.close();
      setState((prev) => consumerClosed(prev, slug));
      setConsumedProducers((prev) => {
        const { [slug]: _gone, ...rest } = prev;
        return rest;
      });
      await signalling(socket).closeConsumer(consumer.id);
    },
    [consumerRequests, socket],
  );

  /**
   * Moves a channel's audio from one Producer to its replacement without a gap. The incoming
   * consumer is negotiated and left paused beside the one still playing — the server creates
   * every consumer paused — and only the step that resumes it closes the outgoing one, so a
   * guest is never subscribed to two voices and never hears silence between them.
   */
  const swapConsumer = useCallback(
    (slug: string, outgoing: string): Promise<MediaStreamTrack> =>
      consumerRequests.request(slug, async () => {
        const transport = await ensureTransport('recv');
        const active = session.current;
        if (!socket || !active) {
          throw new Error(SUPERSEDED);
        }
        const previous = active.consumers.get(slug);
        if (!previous || previous.id !== outgoing) {
          throw new Error(SUPERSEDED);
        }
        const stillSwapping = () =>
          session.current === active && active.consumers.get(slug) === previous;

        const api = signalling(socket);
        const { consumer, producerId } = await negotiateConsumer(slug, active, transport, api);
        if (!stillSwapping()) {
          discardConsumer(consumer, api);
          throw new Error(SUPERSEDED);
        }

        watchConsumerTrack(consumer.track, slug);
        await api.resumeConsumer(consumer.id).catch((cause) => {
          discardConsumer(consumer, api);
          throw cause;
        });
        // Re-checked after the resume: a stop landing during it means the guest wants no
        // audio at all, and adopting the replacement now would start some.
        if (!stillSwapping()) {
          discardConsumer(consumer, api);
          throw new Error(SUPERSEDED);
        }

        active.consumers.set(slug, consumer);
        previous.close();
        // The counters are per consumer; differencing across two would grade neither.
        previousSample.current = null;
        setState((prev) => consumerOpened(prev, slug, consumer.id));
        setConsumedProducers((prev) => ({ ...prev, [slug]: producerId }));
        // Fire and forget: the swap has already succeeded here, and reporting a failed
        // release through this promise would name it a failed listen.
        void api
          .closeConsumer(outgoing)
          .catch((cause) => logError('media: could not release the replaced consumer', cause));
        return consumer.track;
      }),
    [consumerRequests, ensureTransport, negotiateConsumer, socket],
  );

  return {
    state,
    consumedProducers,
    health,
    reconnectRecommended,
    stats,
    prepareSend,
    startProducing,
    stopProducing,
    abandonProducer,
    replaceProducerTrack,
    setProducerPaused,
    setLocalProducerPaused,
    startConsuming,
    stopConsuming,
    swapConsumer,
    release: releaseSession,
  };
}

/**
 * Closes a consumer nobody adopted, on both ends. The transport outlives the channel, so the
 * server would otherwise keep it — and keep counting its guest as listening once resumed. Not
 * awaited: the request reaches the server ahead of anything sent after it.
 */
function discardConsumer(consumer: types.Consumer, api: ReturnType<typeof signalling>): void {
  consumer.close();
  void api.closeConsumer(consumer.id).catch(() => {});
}

/** Often enough that a line going bad shows up within a sentence, cheap enough to ignore. */
const STATS_POLL_MS = 2_000;

/**
 * The browser's default 20ms packetization and default receive jitter buffer are both
 * kept. Enlarging the buffer is the only latency knob left once forwarding is fixed, and
 * spending it would trade away the thing the product exists for.
 */
export const PRODUCER_OPTIONS = {
  codecOptions: { opusStereo: false, opusFec: true, opusDtx: true },
  // mediasoup-client stops the track when the Producer closes unless told not to, and the
  // track belongs to the capture graph, which outlives any one broadcast: ending a
  // broadcast would leave the studio holding an ended track and every later produce would
  // throw. Releasing capture stays `src/lib/audio`'s single path.
  stopTracks: false,
} as const;
