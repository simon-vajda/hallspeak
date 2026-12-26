import type { components } from '@hallspeak/contract/openapi';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Captions, Radio } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useController, useForm } from 'react-hook-form';
import { $api } from '@/api/client';
import { AiTextFields } from '@/components/admin/ai-text-fields';
import { Callout } from '@/components/admin/callout';
import { SwitchRow } from '@/components/admin/switch-row';
import { DialogActions } from '@/components/confirm-dialog';
import { MICRO_LABEL } from '@/components/micro-label';
import { Button } from '@/components/ui/button';
import { DialogClose, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { invalidateAdminEvents } from '@/lib/admin-queries';
import { aiSettingsQueryOptions } from '@/lib/ai-settings';
import {
  aiTextAvailability,
  dependentNames,
  hidingWarning,
  sourceWarning,
} from '@/lib/ai-text-setup';
import {
  type ChannelFormValues,
  channelFormDefaults,
  channelFormSchema,
  channelSettings,
  slugify,
} from '@/lib/channel-form';
import type { ChannelBroadcast } from '@/lib/format';

type AdminEventDetail = components['schemas']['AdminEventDetail'];
type AdminChannel = components['schemas']['AdminChannel'];
type Problem = components['schemas']['Problem'];

function isSlugTaken(error: unknown): error is Problem {
  return (
    typeof error === 'object' && error !== null && (error as Partial<Problem>).code === 'slug_taken'
  );
}

function enabledNote(creating: boolean, hidden: boolean): string {
  if (hidden) {
    return creating
      ? 'Its broadcaster can go live as soon as it exists.'
      : 'Its broadcaster can go live while this is on.';
  }
  return creating
    ? 'Guests can pick it as soon as it exists.'
    : 'Guests can pick it while this is on.';
}

export function ChannelForm({
  event,
  channel,
  broadcast,
  onSaved,
}: {
  event: AdminEventDetail;
  channel?: AdminChannel;
  /** What the channel is doing now; a new one does nothing yet. */
  broadcast?: ChannelBroadcast;
  onSaved: () => void;
}) {
  const creating = !channel;
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  const nameId = useId();
  const slugId = useId();
  const slugNoteId = useId();
  const slugEdited = useRef(false);
  const {
    register,
    control,
    setValue,
    setError,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ChannelFormValues>({
    resolver: zodResolver(channelFormSchema),
    defaultValues: channelFormDefaults(channel),
    mode: 'onSubmit',
  });
  const nameField = register('name');
  const slugField = register('slug');
  const enabled = useController({ control, name: 'enabled' });
  const hidden = useController({ control, name: 'hidden' });
  const settings = useQuery(aiSettingsQueryOptions());
  const others = event.channels.filter((candidate) => candidate.id !== channel?.id);
  const availability = aiTextAvailability({
    hidden: hidden.field.value,
    hasKey: settings.data && settings.data.aiText.keySavedAt !== null,
    otherChannels: others.length,
  });
  const disabling =
    channel?.enabled && !enabled.field.value
      ? sourceWarning(dependentNames(event.channels, channel.id), 'disable')
      : null;
  const hiding =
    broadcast && channel?.enabled && !channel.hidden && hidden.field.value
      ? hidingWarning(broadcast)
      : null;
  const create = $api.useMutation('post', '/admin/events/{id}/channels');
  const update = $api.useMutation('patch', '/admin/channels/{id}');

  const onSubmit = handleSubmit(async (values) => {
    setFailed(false);
    try {
      if (channel) {
        await update.mutateAsync({
          params: { path: { id: channel.id } },
          body: channelSettings(values, availability),
        });
      } else {
        await create.mutateAsync({
          params: { path: { id: event.id } },
          body: { slug: values.slug, ...channelSettings(values, availability) },
        });
      }
      await invalidateAdminEvents(queryClient, event.id);
      onSaved();
    } catch (error) {
      if (isSlugTaken(error)) {
        setError('slug', { message: 'That slug is already used on this event.' });
        return;
      }
      setFailed(true);
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <DialogTitle className="mb-1.5">{creating ? 'New channel' : 'Edit channel'}</DialogTitle>
      <DialogDescription className="mb-5">
        {creating
          ? 'A speaker code is generated when you save. The channel stays disabled until you switch it on.'
          : 'The speaker code and the listener link are untouched — only what is below changes.'}
      </DialogDescription>

      <div className="flex flex-col gap-3.5">
        <Field className="gap-1.5">
          <FieldLabel htmlFor={nameId} className={MICRO_LABEL}>
            Name
          </FieldLabel>
          <Input
            id={nameId}
            autoComplete="off"
            placeholder="Español"
            aria-invalid={errors.name ? true : undefined}
            {...nameField}
            onChange={(change) => {
              nameField.onChange(change);
              if (creating && !slugEdited.current) {
                setValue('slug', slugify(change.target.value));
              }
            }}
          />
          <FieldError errors={[errors.name]} />
        </Field>

        <Field className="gap-1.5">
          <FieldLabel htmlFor={slugId} className={MICRO_LABEL}>
            Slug
          </FieldLabel>
          {creating ? (
            <Input
              id={slugId}
              autoComplete="off"
              spellCheck={false}
              placeholder="espanol"
              aria-invalid={errors.slug ? true : undefined}
              aria-describedby={slugNoteId}
              className="font-mono"
              {...slugField}
              onChange={(change) => {
                slugEdited.current = true;
                slugField.onChange(change);
              }}
            />
          ) : (
            <Input
              id={slugId}
              readOnly
              value={channel.slug}
              aria-describedby={slugNoteId}
              className="font-mono text-muted-foreground"
            />
          )}
          <FieldDescription id={slugNoteId} className="text-meta">
            {creating
              ? 'This becomes part of the listener link and is permanent once the channel exists.'
              : 'Fixed once the channel exists — changing it would break every printed QR code.'}
          </FieldDescription>
          <FieldError errors={[errors.slug]} />
        </Field>

        <div className="rounded-lg border border-border bg-secondary">
          <SwitchRow
            title={creating ? 'Enable straight away' : 'Enabled'}
            description={enabledNote(creating, hidden.field.value)}
            checked={enabled.field.value}
            onCheckedChange={enabled.field.onChange}
          >
            {disabling && (
              <Callout tone="warn" icon={<Captions aria-hidden />} className="mt-3">
                {disabling}
              </Callout>
            )}
          </SwitchRow>
          <SwitchRow
            title="Hidden"
            description="For a channel that only carries the original speech for AI text. Guests don’t see it."
            checked={hidden.field.value}
            onCheckedChange={hidden.field.onChange}
          >
            {hiding && (
              <Callout tone="destructive" icon={<Radio aria-hidden />} className="mt-3">
                {hiding}
              </Callout>
            )}
          </SwitchRow>
          <AiTextFields
            control={control}
            availability={availability}
            sources={others}
            provider={settings.data?.aiText.provider ?? 'soniox'}
          />
        </div>
      </div>

      {failed && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {creating
            ? 'Could not create the channel. Nothing was saved — try again.'
            : 'Could not save your changes. The channel is as it was — try again.'}
        </p>
      )}

      <DialogActions>
        <DialogClose render={<Button variant="outline" size="action" />}>Cancel</DialogClose>
        <Button type="submit" size="action" disabled={isSubmitting}>
          {creating ? 'Add channel' : 'Save changes'}
        </Button>
      </DialogActions>
    </form>
  );
}
