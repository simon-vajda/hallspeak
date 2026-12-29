import { Link } from '@tanstack/react-router';
import { useLayoutEffect, useRef } from 'react';
import { AppHeader } from '@/components/app-header';
import { Button } from '@/components/ui/button';
import {
  GET_READY,
  HANDED_OVER_NOTE,
  HANDED_OVER_TITLE,
  listenToChannel,
} from '@/lib/handover-copy';
import type { listenTarget } from './speaker-studio-state';

export function SpeakerHandedOver({
  eventName,
  pin,
  channelName,
  listen,
  onGetReady,
}: {
  eventName: string;
  pin: string;
  channelName: string;
  /** Null on a channel guests have no page for. */
  listen: ReturnType<typeof listenTarget>;
  onGetReady: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus();
  }, []);

  return (
    <div className="relative flex min-h-dvh flex-col">
      <AppHeader share={{ pin, eventName }} />

      <main className="mx-auto flex w-full max-w-shell flex-1 flex-col px-gutter pt-4 pb-7.5 text-center lg:justify-center lg:px-10 lg:py-12">
        <div className="flex flex-1 flex-col items-center justify-center lg:flex-none">
          <h1
            ref={heading}
            tabIndex={-1}
            className="max-w-130 text-balance text-hero outline-none lg:text-screen-lg"
          >
            {HANDED_OVER_TITLE}
          </h1>
          <p className="mt-4.25 text-body-lg text-muted-foreground">{HANDED_OVER_NOTE}</p>
        </div>

        <div className="mt-8.25 flex flex-col gap-2.5 lg:flex-row lg:justify-center lg:gap-3.5">
          <Button size="pill" onClick={onGetReady}>
            {GET_READY}
          </Button>
          {listen ? (
            <Button
              variant="secondary"
              size="pill"
              nativeButton={false}
              render={<Link {...listen} />}
              className="min-w-0 lg:max-w-100 lg:shrink"
            >
              <span className="truncate">{listenToChannel(channelName)}</span>
            </Button>
          ) : null}
        </div>
      </main>
    </div>
  );
}
