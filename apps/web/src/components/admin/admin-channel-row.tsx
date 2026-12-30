import type { components } from '@hallspeak/contract/openapi';
import { Link } from '@tanstack/react-router';
import {
  Captions,
  ExternalLink,
  EyeOff,
  Languages,
  Pencil,
  RefreshCw,
  Trash2,
  TriangleAlert,
  Volume2,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { AiSettingsLink } from '@/components/admin/ai-settings-link';
import { ChannelChip } from '@/components/admin/channel-chips';
import { ChannelEnabledSwitch } from '@/components/admin/channel-enabled-switch';
import { ChannelFormDialog } from '@/components/admin/channel-form-dialog';
import { DeleteChannelDialog } from '@/components/admin/delete-channel-dialog';
import { INLINE_ACTION } from '@/components/admin/inline-action';
import { RegenerateSpeakerCodeDialog } from '@/components/admin/regenerate-speaker-code-dialog';
import { CopyButton } from '@/components/copy-button';
import { LiveBadge } from '@/components/live-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { aiTextLabel, aiTextSourceLabel, dependentNames } from '@/lib/ai-text-setup';
import {
  aiVoiceLabel,
  aiVoiceSourceLabel,
  voiceBadge,
  voicesFrom,
  voiceTrouble,
} from '@/lib/ai-voice-setup';
import { type ChannelBroadcast, STATUS_UNKNOWN } from '@/lib/format';
import { cn } from '@/lib/utils';

type AdminEventDetail = components['schemas']['AdminEventDetail'];
type AdminChannel = components['schemas']['AdminChannel'];

export function AdminChannelRow({
  event,
  channel,
  broadcastOf,
}: {
  event: AdminEventDetail;
  channel: AdminChannel;
  broadcastOf: (channelId: number) => ChannelBroadcast;
}) {
  const [editing, setEditing] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const voice = channel.kind === 'ai_voice';
  const broadcast = broadcastOf(channel.id);
  const dependents = dependentNames(event.channels, channel.id);
  const voices = voicesFrom(event.channels, channel.id).map(({ id, name }) => ({
    name,
    broadcast: broadcastOf(id),
  }));
  const translation = aiVoiceLabel(channel, event.channels);
  const trouble = voiceTrouble(channel, broadcast);
  const aiText = aiTextLabel(channel, event.channels);
  const listenerPath = `/events/${event.pin}/${channel.slug}`;
  const speakerUrl = `${window.location.origin}${listenerPath}?speaker_code=${encodeURIComponent(channel.speakerCode)}`;

  return (
    <li className="flex flex-col gap-3.5 border-t border-border px-panel py-4.25 lg:flex-row lg:items-center lg:gap-4">
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <h3 className="min-w-0 truncate text-subtitle">{channel.name}</h3>
          {voice && (
            <ChannelChip enabled className="shrink-0">
              AI voice
            </ChannelChip>
          )}
          <BroadcastBadge kind={channel.kind} broadcast={broadcast} />
        </div>
        {translation && <RowNote icon={<Languages />}>{translation}</RowNote>}
        {trouble && (
          <RowNote
            icon={<TriangleAlert />}
            className={trouble.tone === 'admin' ? 'text-destructive' : 'text-warn-on-muted'}
          >
            {trouble.message} {trouble.fix === 'settings' && <AiSettingsLink />}
            {trouble.fix === 'source' && (
              <button type="button" onClick={() => setEditing(true)} className={INLINE_ACTION}>
                Choose another
              </button>
            )}
          </RowNote>
        )}
        {channel.hidden ? (
          <RowNote icon={<EyeOff />}>Hidden from guests</RowNote>
        ) : (
          <Link
            to="/events/$pin/$slug"
            params={{ pin: event.pin, slug: channel.slug }}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open the listener page for ${channel.name} in a new tab`}
            className="mt-1 block truncate font-mono text-muted-foreground text-xs hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
          >
            {listenerPath}
          </Link>
        )}
        {!channel.hidden && broadcast.state === 'on-air' && (
          <p className="mt-1 text-meta text-muted-foreground">{broadcast.listeners} listening</p>
        )}
        {voices.length > 0 && (
          <RowNote icon={<Volume2 />}>{aiVoiceSourceLabel(voices.map(({ name }) => name))}</RowNote>
        )}
        {dependents.length > 0 && (
          <RowNote icon={<Captions />}>{aiTextSourceLabel(dependents)}</RowNote>
        )}
        {aiText && <RowNote icon={<Captions />}>{aiText}</RowNote>}
        {voice && (
          <a
            href={speakerUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open the control page for ${channel.name} in a new tab`}
            className="mt-1.5 inline-flex items-center gap-1.5 text-meta font-semibold hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
          >
            Open control page
            <ExternalLink aria-hidden className="size-3.25" />
          </a>
        )}
      </div>

      <fieldset
        aria-label={`${channel.name} channel`}
        className="flex shrink-0 flex-wrap items-center gap-2"
      >
        <CopyButton
          value={speakerUrl}
          label={voice ? 'Copy control link' : 'Copy speaker link'}
          variant="outline"
          size="action-sm"
        />
        <Button
          variant="outline"
          onClick={() => setRegenerating(true)}
          aria-label={`Regenerate the ${voice ? 'control' : 'speaker'} code for ${channel.name}`}
          size="action-sm"
        >
          <RefreshCw />
          Regenerate
        </Button>
        <Button
          variant="outline"
          onClick={() => setEditing(true)}
          aria-label={`Edit ${channel.name}`}
          size="action-sm"
          className="size-11 px-0 lg:size-8.25"
        >
          <Pencil />
        </Button>
        <Button
          variant="outline"
          onClick={() => setDeleting(true)}
          aria-label={`Delete ${channel.name}`}
          size="action-sm"
          className="size-11 px-0 text-destructive hover:bg-destructive-muted hover:text-destructive lg:size-8.25"
        >
          <Trash2 />
        </Button>
        <ChannelEnabledSwitch
          channel={channel}
          broadcast={broadcast}
          dependents={dependents}
          voices={voices}
        />
      </fieldset>

      <ChannelFormDialog
        event={event}
        channel={channel}
        broadcast={broadcast}
        broadcastOf={broadcastOf}
        open={editing}
        onOpenChange={setEditing}
      />
      <RegenerateSpeakerCodeDialog
        channel={channel}
        broadcast={broadcast}
        open={regenerating}
        onOpenChange={setRegenerating}
      />
      <DeleteChannelDialog
        channel={channel}
        broadcast={broadcast}
        remaining={event.channels.length - 1}
        dependents={dependents}
        voices={voices}
        open={deleting}
        onOpenChange={setDeleting}
      />
    </li>
  );
}

function RowNote({
  icon,
  className,
  children,
}: {
  icon: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <p
      className={cn(
        'mt-1 flex items-start gap-1.5 text-meta text-muted-foreground [&>svg]:mt-px [&>svg]:size-3.5 [&>svg]:shrink-0',
        className,
      )}
    >
      {icon}
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/**
 * The broadcast axis alone: whether an interpreter or an AI voice is on this channel. Enablement is the
 * switch's to print, and the listener count is its own line — a badge that carried either would
 * have to redraw to say the other changed. The withheld dash is a withholding rather than a
 * relabelling: a dead poll says nothing about the world, so it makes no claim and carries no dot.
 */
function BroadcastBadge({
  kind,
  broadcast,
}: {
  kind: AdminChannel['kind'];
  broadcast: ChannelBroadcast;
}) {
  if (broadcast.state === 'withheld') {
    return (
      <Badge
        variant="outline"
        className="shrink-0 border-dashed bg-transparent text-muted-foreground uppercase"
      >
        —<span className="sr-only normal-case">{STATUS_UNKNOWN}</span>
      </Badge>
    );
  }

  if (kind === 'ai_voice') {
    return <LiveBadge {...voiceBadge(broadcast)} className="shrink-0" />;
  }

  return (
    <LiveBadge
      live={broadcast.state === 'on-air'}
      label={broadcast.state === 'on-air' ? 'On air' : 'Offline'}
      className="shrink-0"
    />
  );
}
