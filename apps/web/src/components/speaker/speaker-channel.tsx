import { useSocket } from '@hallspeak/client-core/socket';
import type { components } from '@hallspeak/contract/openapi';
import { useState } from 'react';
import { SpeakerStudio } from '@/components/speaker/speaker-studio';
import { connectSocket } from '@/lib/socket';

type PublicChannelView = components['schemas']['PublicChannelView'];

export function SpeakerChannel({
  view,
  speakerCode,
}: {
  view: PublicChannelView;
  speakerCode: string;
}) {
  // Generated once per mounted studio and held in memory only, so it identifies this page
  // rather than a person and survives every Socket.IO reconnect, which replays the auth
  // payload verbatim. A reload or a second tab is deliberately a different studio.
  const [studioSession] = useState(() => crypto.randomUUID());
  const {
    status,
    hasConnected,
    channelStatuses,
    listeners,
    listenerHistory,
    reports,
    reportResolutions,
    reportsKnown,
    handover,
    handoverKnown,
    requestHandover,
    cancelHandover,
    confirmHandover,
    takeOver,
    studioSettings,
    aiTextStatus,
    aiText,
    showAiTextPanel,
    socket,
  } = useSocket(
    {
      pin: view.event.pin,
      speakerCode,
      studioSession,
    },
    connectSocket,
  );
  return (
    <SpeakerStudio
      eventName={view.event.name}
      pin={view.event.pin}
      channel={view.channel}
      speakerCode={speakerCode}
      listeners={listeners[view.channel.slug]}
      listenerHistory={listenerHistory[view.channel.slug]}
      reports={reports[view.channel.slug] ?? []}
      reportResolution={reportResolutions[view.channel.slug] ?? null}
      reportsKnown={reportsKnown}
      socket={socket}
      status={status}
      hasConnected={hasConnected}
      channelStatus={channelStatuses[view.channel.slug]}
      handover={handover[view.channel.slug]}
      handoverKnown={handoverKnown}
      onRequestHandover={requestHandover}
      onCancelHandover={cancelHandover}
      onConfirmHandover={confirmHandover}
      onTakeOver={takeOver}
      settings={studioSettings}
      aiTextStatus={aiTextStatus}
      aiText={aiText}
      onShowAiTextPanel={showAiTextPanel}
    />
  );
}
