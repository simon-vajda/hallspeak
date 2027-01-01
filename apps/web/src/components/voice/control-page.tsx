import type {
  AiTextState,
  AnchoredListenerPoint,
  AnchoredResolution,
  AnchoredRow,
} from '@hallspeak/client-core/channel';
import type { AnchoredVoice, SocketClient } from '@hallspeak/client-core/socket';
import type { components } from '@hallspeak/contract/openapi';
import { Volume2, VolumeX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AiVoiceChip } from '@/components/ai-voice-chip';
import { AppHeader } from '@/components/app-header';
import { GuestAccessLine } from '@/components/guest-access-line';
import { ListenerHistoryPanel } from '@/components/listener-history-panel';
import { ListenerReports } from '@/components/listener-reports';
import { OnAirStats } from '@/components/on-air-stats';
import { PlayTarget } from '@/components/play-target';
import { StudioTitle } from '@/components/studio-title';
import { VersionFooter } from '@/components/version-footer';
import { ControlMessage } from '@/components/voice/control-message';
import { ListenIn } from '@/components/voice/listen-in';
import { SourceCard } from '@/components/voice/source-card';
import { VoiceTextPanel } from '@/components/voice/voice-text-panel';
import { logError } from '@/lib/log';
import type { GuestAccess } from '@/lib/studio-access';
import { controlBadge, controlMessage, endsListenIn } from '@/lib/voice-copy';

type PublicChannel = components['schemas']['PublicChannel'];

export function ControlPage({
  eventName,
  pin,
  channel,
  connected,
  voice,
  text,
  guests,
  listeners,
  listenerHistory,
  reports,
  reportResolution,
  reportsKnown,
  socket,
  onMute,
}: {
  eventName: string;
  pin: string;
  channel: PublicChannel;
  connected: boolean;
  /** As last heard, which an outage does not clear. Null until the server first said. */
  voice: AnchoredVoice | null;
  text: AiTextState;
  guests: GuestAccess;
  listeners: number | undefined;
  listenerHistory: AnchoredListenerPoint[] | undefined;
  reports: AnchoredRow[];
  reportResolution: AnchoredResolution | null;
  reportsKnown: boolean;
  socket: SocketClient | null;
  onMute: (muted: boolean) => Promise<void>;
}) {
  const [listening, setListening] = useState(false);
  const known = connected ? voice : null;
  const ended = endsListenIn(known);
  useEffect(() => {
    if (ended) {
      setListening(false);
    }
  }, [ended]);

  const muted = voice?.muted ?? false;
  const onAir = voice !== null && voice.onAirStartedAt !== null;

  return (
    <div className="relative flex min-h-dvh flex-col">
      <AppHeader share={{ pin, eventName }} />

      <main className="mx-auto flex w-full max-w-shell flex-1 flex-col px-gutter pt-4 pb-7.5 lg:px-10 lg:pt-11 lg:pb-12">
        <div className="flex flex-col lg:grid lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start lg:gap-x-8.5">
          {/* Sticky like the studio's stage, so that Mute stays in reach beside long panels. */}
          <div className="flex flex-col items-center lg:sticky lg:top-[min(calc(var(--spacing-header)+--spacing(11)),calc(100dvh-37.5rem))]">
            <StudioTitle eventName={eventName} name={channel.name} badge={controlBadge(known)}>
              <AiVoiceChip className="mt-2.75" />
            </StudioTitle>
            <div className="mt-4.5 flex justify-center py-10">
              <PlayTarget
                icon={muted ? <VolumeX /> : <Volume2 />}
                label={muted ? 'Muted' : 'Mute'}
                variant={muted ? 'danger' : 'live'}
                rings={known?.condition.state === 'speaking'}
                disabled={known === null}
                onClick={() => {
                  onMute(!muted).catch((cause) =>
                    logError('voice: could not change the mute', cause),
                  );
                }}
              />
            </div>
            <ControlMessage
              message={controlMessage({
                voice: known,
                guests,
                listeners,
                listeningIn: listening,
              })}
              lost={known === null}
            />
            <GuestAccessLine
              access={guests}
              pin={pin}
              slug={channel.slug}
              className="mt-3.5 hidden min-h-touch lg:flex"
            />
          </div>

          <div className="mt-4.5 flex flex-col gap-2.5 lg:mt-0 lg:gap-4">
            {onAir ? (
              <ListenerReports rows={reports} resolution={reportResolution} known={reportsKnown} />
            ) : null}
            {voice ? <VoiceTextPanel voice={voice} connected={connected} text={text} /> : null}
            {onAir ? (
              <OnAirStats startedAt={voice.onAirStartedAt} listeners={listeners} guests={guests} />
            ) : null}
            {voice ? <SourceCard voice={voice} connected={connected} /> : null}
            <ListenIn
              socket={socket}
              slug={channel.slug}
              voice={known}
              listening={listening}
              onListeningChange={setListening}
            />
            {onAir && guests !== 'hidden' ? (
              <ListenerHistoryPanel history={guests === 'open' ? listenerHistory : undefined} />
            ) : null}
          </div>
        </div>

        <GuestAccessLine
          access={guests}
          pin={pin}
          slug={channel.slug}
          className="mt-auto min-h-touch pt-6 lg:hidden"
        />
      </main>

      <VersionFooter />
    </div>
  );
}
