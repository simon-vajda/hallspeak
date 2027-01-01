import { consumerPlan, mayAttachConsumerTrack } from '@hallspeak/client-core/media';
import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react';
import { logError } from '@/lib/log';
import { isPlaybackAborted } from './playback-aborted';
import { isSuperseded } from './superseded';
import type { useMedia } from './use-media';

/**
 * Plays one channel's audio into an `<audio>` element for as long as it is wanted.
 *
 * Producer existence is safe to gate on because it arrives independently of the listener's
 * gesture. This is not the deadlock where the signal can only arrive after the control has
 * already been pressed.
 *
 * What to open and what to close is `consumerPlan`'s decision, not this hook's: a switch, an
 * interpreter dropping and a hold overlap, and deciding them separately here is how the
 * previous channel's consumer gets left open.
 */
export function useChannelAudio({
  audio,
  media,
  slug,
  wanted,
  online,
  producerId,
  incomingProducerId,
}: {
  audio: RefObject<HTMLAudioElement | null>;
  media: ReturnType<typeof useMedia>;
  slug: string;
  wanted: boolean;
  /** A producer exists and the connection to it is up. */
  online: boolean;
  /** Producer to receive; null until a status names one. */
  producerId: string | null;
  /** Set only while a replacement interpreter is transmitting beside the current one. */
  incomingProducerId: string | null;
}): void {
  const { startConsuming, stopConsuming, swapConsumer, consumedProducers } = media;
  const consumers = media.state.consumers;
  const activeSlug = wanted ? slug : null;
  const requestRef = useRef({ activeSlug, online });
  useLayoutEffect(() => {
    requestRef.current = { activeSlug, online };
  }, [activeSlug, online]);

  useEffect(() => {
    const plan = consumerPlan({
      consumers,
      consumedProducers,
      activeSlug,
      online,
      producerId,
      incomingProducerId,
    });
    for (const closing of plan.close) {
      // Only telling the server can fail, and a socket that is already gone is the usual reason.
      void stopConsuming(closing).catch(() => {});
    }

    const attach = (requestedSlug: string, track: MediaStreamTrack) => {
      if (
        !mayAttachConsumerTrack({
          requestedSlug,
          ...requestRef.current,
          trackEnded: track.readyState === 'ended',
        })
      ) {
        return;
      }
      const element = audio.current;
      if (!element) {
        return;
      }
      element.srcObject = new MediaStream([track]);
      void element.play().catch((cause) => {
        if (!isPlaybackAborted(cause)) {
          logError('media: could not start audio playback', cause);
        }
      });
    };

    const report = (requestedSlug: string, cause: unknown) => {
      // Swallowed silently, a failed consume left the screen claiming it was waiting.
      if (
        requestRef.current.activeSlug === requestedSlug &&
        requestRef.current.online &&
        !isSuperseded(cause)
      ) {
        logError('media: could not listen', cause);
      }
    };

    const swap = plan.swap;
    if (swap) {
      void swapConsumer(swap.slug, swap.outgoing)
        .then((track) => attach(swap.slug, track))
        .catch((cause) => report(swap.slug, cause));
      return;
    }

    if (!plan.consume) {
      return;
    }

    const requestedSlug = plan.consume;
    void startConsuming(requestedSlug)
      .then((track) => attach(requestedSlug, track))
      .catch((cause) => report(requestedSlug, cause));
  }, [
    audio,
    consumers,
    consumedProducers,
    activeSlug,
    online,
    producerId,
    incomingProducerId,
    startConsuming,
    stopConsuming,
    swapConsumer,
  ]);

  // The media session can outlive the page that plays, so without this the channel keeps
  // playing into it and its guest keeps being counted. Through a ref, so a replaced socket
  // does not run it early.
  const stopConsumingRef = useRef(stopConsuming);
  stopConsumingRef.current = stopConsuming;
  useEffect(
    () => () => {
      void stopConsumingRef.current(slug).catch(() => {});
    },
    [slug],
  );
}
