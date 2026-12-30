import type { components } from '@hallspeak/contract/openapi';
import { Captions, PowerOff, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { $api } from '@/api/client';
import { Callout } from '@/components/admin/callout';
import { EnabledSwitch } from '@/components/admin/enabled-switch';
import { LiveWarning } from '@/components/admin/live-warning';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { channelLiveWarning, disableConfirmation, disablingEffect } from '@/lib/admin-live-warning';
import { eventScope, useOptimisticEventUpdate } from '@/lib/admin-queries';
import { sourceWarning } from '@/lib/ai-text-setup';
import { voiceSourceWarning } from '@/lib/ai-voice-setup';
import type { ChannelBroadcast } from '@/lib/format';

type AdminChannel = components['schemas']['AdminChannel'];

export function ChannelEnabledSwitch({
  channel,
  broadcast,
  dependents,
  voices,
}: {
  channel: AdminChannel;
  broadcast: ChannelBroadcast;
  /** Names of the channels that take their AI text from this one. */
  dependents: string[];
  /** The AI voices made from this one, and what each is doing. */
  voices: { name: string; broadcast: ChannelBroadcast }[];
}) {
  const cache = useOptimisticEventUpdate(channel.eventId);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const warning = channelLiveWarning({ ...channel, broadcast });
  const notice = disableConfirmation({ warning, liveKnown: broadcast.state !== 'withheld' });
  const sourceNote = sourceWarning(dependents, 'disable');
  const voicesNote = voiceSourceWarning(voices, 'disable');
  const { mutate } = $api.useMutation('patch', '/admin/channels/{id}', {
    scope: { id: eventScope(channel.eventId) },
    onMutate: ({ body }) => {
      setFailed(false);
      return cache.apply((event) => ({
        ...event,
        channels: event.channels.map((candidate) =>
          candidate.id === channel.id
            ? { ...candidate, enabled: body.enabled ?? candidate.enabled }
            : candidate,
        ),
      }));
    },
    onError: (_error, _variables, previous) => {
      cache.rollback(previous);
      setFailed(true);
    },
    onSettled: cache.settle,
  });

  const disable = () => mutate({ params: { path: { id: channel.id } }, body: { enabled: false } });

  return (
    <>
      <EnabledSwitch
        checked={channel.enabled}
        failed={failed}
        label={`Enable ${channel.name}`}
        onCheckedChange={(enabled) => {
          // Only switching off asks, and only when something may go with it: enabling never
          // takes anything down, and an idle channel nobody depends on stays one press.
          if (!enabled && (notice || sourceNote || voicesNote)) {
            setConfirming(true);
            return;
          }
          mutate({ params: { path: { id: channel.id } }, body: { enabled } });
        }}
      />

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        icon={<PowerOff className="size-5" />}
        title={`Disable ${channel.name}?`}
        confirmLabel="Disable anyway"
        cancelLabel="Leave it on"
        onConfirm={() => {
          setConfirming(false);
          disable();
        }}
      >
        {notice && <LiveWarning tone={notice.tone}>{notice.message}</LiveWarning>}
        {voicesNote && (
          <Callout tone="destructive" icon={<Volume2 aria-hidden />}>
            {voicesNote}
          </Callout>
        )}
        {sourceNote && (
          <Callout tone="warn" icon={<Captions aria-hidden />}>
            {sourceNote}
          </Callout>
        )}
        <p>{disablingEffect({ ...channel, isVoiceSource: voices.length > 0 })}</p>
      </ConfirmDialog>
    </>
  );
}
