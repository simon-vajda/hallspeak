import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Less than a line, so a touch that barely moves the text is not read as scrolling back. */
const END_TOLERANCE_PX = 8;

export interface ScrollPosition {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}

export function isAtEnd({ scrollTop, scrollHeight, clientHeight }: ScrollPosition): boolean {
  return scrollHeight - clientHeight - scrollTop <= END_TOLERANCE_PX;
}

/**
 * Keeps the end of a growing text in view until its reader scrolls up, and again from when they
 * return to the end. `content` is whatever makes the text grow.
 */
export function useFollowScroll(
  ref: RefObject<HTMLElement | null>,
  content: unknown,
): { following: boolean; onScroll: () => void; toLatest: () => void } {
  const [following, setFollowing] = useState(true);
  const followingRef = useRef(true);

  const follow = useCallback((next: boolean) => {
    followingRef.current = next;
    setFollowing(next);
  }, []);

  const pin = useCallback(() => {
    const element = ref.current;
    if (element && followingRef.current) {
      element.scrollTop = element.scrollHeight;
    }
  }, [ref]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: new content is what moves the end
  useLayoutEffect(pin, [pin, content]);

  // The box changes size without a scroll event, and the end would slip out of view.
  useEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    const observer = new ResizeObserver(pin);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, pin]);

  const onScroll = useCallback(() => {
    if (ref.current) {
      follow(isAtEnd(ref.current));
    }
  }, [ref, follow]);

  const toLatest = useCallback(() => {
    follow(true);
    pin();
  }, [follow, pin]);

  return { following, onScroll, toLatest };
}
