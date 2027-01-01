import type { components } from '@hallspeak/contract/openapi';
import { useQueryClient } from '@tanstack/react-query';
import { Captions, Trash2, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { $api } from '@/api/client';
import { Callout } from '@/components/admin/callout';
import { LiveWarning } from '@/components/admin/live-warning';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { channelLiveWarning } from '@/lib/admin-live-warning';
import { invalidateAdminEvents } from '@/lib/admin-queries';
import { sourceWarning } from '@/lib/ai-text-setup';
import { voiceSourceWarning } from '@/lib/ai-voice-setup';
import { type ChannelBroadcast, plural } from '@/lib/format';

type AdminChannel = components['schemas']['AdminChannel'];

export function DeleteChannelDialog({
  channel,
  broadcast,
  remaining,
  dependents,
  voices,
  open,
  onOpenChange,
}: {
  channel: AdminChannel;
  broadcast: ChannelBroadcast;
  remaining: number;
  /** Names of the channels that take their AI text from this one. */
  dependents: string[];
  /** The AI voices made from this one, and what each is doing. */
  voices: { name: string; broadcast: ChannelBroadcast }[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const warning = channelLiveWarning({ ...channel, broadcast });
  const sourceNote = sourceWarning(dependents, 'delete');
  const voicesNote = voiceSourceWarning(voices, 'delete');
  const link = channel.kind === 'ai_voice' ? 'control link' : 'speaker link';
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  const { mutate, isPending } = $api.useMutation('delete', '/admin/channels/{id}', {
    onMutate: () => setFailed(false),
    onSuccess: async () => {
      await invalidateAdminEvents(queryClient, channel.eventId);
      onOpenChange(false);
    },
    onError: () => setFailed(true),
  });

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      icon={<Trash2 className="size-5" />}
      title={`Delete ${channel.name}?`}
      confirmLabel="Delete"
      cancelLabel="Keep channel"
      pending={isPending}
      error={failed ? 'Could not delete the channel. Nothing was removed — try again.' : undefined}
      onConfirm={() => mutate({ params: { path: { id: channel.id } } })}
    >
      <p>
        {channel.hidden ? (
          `Its ${link} stops working immediately.`
        ) : (
          <>
            <span className="font-mono">/{channel.slug}</span> stops resolving immediately and
            anyone listening to it will be disconnected.
          </>
        )}{' '}
        The event keeps its PIN
        {remaining > 0
          ? ` and its other ${plural(remaining, 'channel')}`
          : ', but it is left with no channels at all'}
        .
      </p>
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
      {warning && <LiveWarning>{warning}</LiveWarning>}
      <p>
        This cannot be undone. A channel added again later gets a different{' '}
        {channel.kind === 'ai_voice' ? 'control link' : 'speaker code'}.
      </p>
    </ConfirmDialog>
  );
}
