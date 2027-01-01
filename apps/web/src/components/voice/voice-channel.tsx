import { useSocket } from '@hallspeak/client-core/socket';
import type { components } from '@hallspeak/contract/openapi';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ControlPage } from '@/components/voice/control-page';
import { ControlSkeleton } from '@/components/voice/control-skeleton';
import { publicChannelQueryOptions } from '@/lib/public-queries';
import { newConnection } from '@/lib/socket';
import { guestAccess } from '@/lib/studio-access';
import { useSettledFlag } from '@/lib/use-settled-flag';

type PublicChannelView = components['schemas']['PublicChannelView'];

/** How long the first connection may take before the page says that it has none. */
const FIRST_CONNECTION_MS = 5_000;

export function VoiceChannel({
  view,
  speakerCode,
}: {
  view: PublicChannelView;
  speakerCode: string;
}) {
  const [studioSession] = useState(() => crypto.randomUUID());
  const [connect, setConnect] = useState(newConnection);
  const { pin } = view.event;
  const { slug } = view.channel;
  const session = useSocket({ pin, speakerCode, studioSession }, connect);
  const { status, error, voice } = session;

  // A session the server ended does not come back by itself. Asking for the channel again
  // replaces this page with the reason, or shows that a new connection will be accepted.
  const queryClient = useQueryClient();
  useEffect(() => {
    if (error === null) {
      return;
    }
    let cancelled = false;
    queryClient
      .fetchQuery({ ...publicChannelQueryOptions(pin, slug, speakerCode), staleTime: 0 })
      .then(
        () => {
          if (!cancelled && error === 'session_ended') {
            setConnect(newConnection);
          }
        },
        () => {},
      );
    return () => {
      cancelled = true;
    };
  }, [error, queryClient, pin, slug, speakerCode]);

  const waiting = useSettledFlag(voice === null, FIRST_CONNECTION_MS);
  if (voice === null && !waiting) {
    return <ControlSkeleton />;
  }

  return (
    <ControlPage
      eventName={view.event.name}
      pin={pin}
      channel={view.channel}
      connected={status === 'connected' && voice !== null}
      voice={voice}
      text={session.voiceText}
      guests={guestAccess(session.studioSettings)}
      listeners={session.listeners[slug]}
      listenerHistory={session.listenerHistory[slug]}
      reports={session.reports[slug] ?? []}
      reportResolution={session.reportResolutions[slug] ?? null}
      reportsKnown={session.reportsKnown}
      socket={session.socket}
      onMute={session.muteVoice}
    />
  );
}
