import type { components } from '@hallspeak/contract/openapi';
import { Link } from '@tanstack/react-router';
import { EyeOff, Info, KeyRound, RefreshCw } from 'lucide-react';
import { useId } from 'react';
import { type Control, useController } from 'react-hook-form';
import { $api } from '@/api/client';
import { Callout } from '@/components/admin/callout';
import { OptionSelect } from '@/components/admin/option-select';
import { SwitchRow } from '@/components/admin/switch-row';
import { MICRO_LABEL } from '@/components/micro-label';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { AI_FEATURES } from '@/lib/ai-settings';
import { type AiTextAvailability, languageOptions } from '@/lib/ai-text-setup';
import type { ChannelFormValues } from '@/lib/channel-form';

type AdminChannel = components['schemas']['AdminChannel'];

export function AiTextFields({
  control,
  availability,
  sources,
  provider,
}: {
  control: Control<ChannelFormValues>;
  availability: AiTextAvailability;
  sources: AdminChannel[];
  provider: components['schemas']['AiTextProviderId'];
}) {
  const sourceId = useId();
  const languageId = useId();
  const on = useController({ control, name: 'aiText.on' });
  const source = useController({ control, name: 'aiText.sourceChannelId' });
  const language = useController({ control, name: 'aiText.targetLanguage' });
  const ready = availability === 'ready';
  const editing = ready && on.field.value;
  const offered = $api.useQuery(
    'get',
    '/admin/ai-settings/ai-text/languages',
    {},
    { enabled: editing, retry: false, staleTime: Number.POSITIVE_INFINITY },
  );
  const failed = offered.isError && !offered.isFetching;

  return (
    <SwitchRow
      title="AI text"
      description={
        availability === 'hidden'
          ? 'Not available on a hidden channel.'
          : 'Shows this channel’s interpreters the speaker’s words and a translation.'
      }
      checked={on.field.value && availability !== 'hidden'}
      onCheckedChange={on.field.onChange}
      disabled={!ready}
    >
      {availability === 'no_key' && (
        <Callout icon={<KeyRound aria-hidden />} className="mt-3">
          AI text needs a provider key.{' '}
          <Link
            to="/admin/ai-settings"
            className="font-semibold underline underline-offset-3 hover:text-foreground focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
          >
            Open AI settings
          </Link>
        </Callout>
      )}
      {availability === 'no_source' && (
        <Callout icon={<Info aria-hidden />} className="mt-3">
          This event has no other channel to translate from. Add one for the original speech first.
        </Callout>
      )}

      {editing && (
        <div className="mt-3.5 flex flex-col gap-3">
          <Field className="gap-1.5">
            <FieldLabel htmlFor={sourceId} className={MICRO_LABEL}>
              Source channel
            </FieldLabel>
            <OptionSelect
              ref={source.field.ref}
              id={sourceId}
              options={sources.map(({ id, name, hidden }) => ({
                value: id,
                label: name,
                note: hidden && (
                  <span className="flex items-center gap-1.25 text-meta text-muted-foreground">
                    <EyeOff className="size-3.5" />
                    Hidden
                  </span>
                ),
              }))}
              value={source.field.value}
              onValueChange={source.field.onChange}
              placeholder="Choose a channel"
              invalid={source.fieldState.invalid}
            />
            <FieldError errors={[source.fieldState.error]} />
          </Field>

          <Field className="gap-1.5">
            <FieldLabel htmlFor={languageId} className={MICRO_LABEL}>
              Target language
            </FieldLabel>
            <OptionSelect
              ref={language.field.ref}
              id={languageId}
              options={languageOptions(offered.data?.languages, language.field.value)}
              value={language.field.value}
              onValueChange={language.field.onChange}
              placeholder={
                failed
                  ? 'Languages unavailable'
                  : offered.data
                    ? 'Choose a language'
                    : 'Loading languages…'
              }
              disabled={!offered.data}
              invalid={language.fieldState.invalid}
            />
            {failed ? (
              <>
                <FieldError>
                  Could not load the languages from {AI_FEATURES.aiText.provider}. Nothing was
                  changed.
                </FieldError>
                <Button
                  variant="outline"
                  size="action-sm"
                  onClick={() => void offered.refetch()}
                  className="mt-1 w-auto! self-start"
                >
                  <RefreshCw />
                  Try again
                </Button>
              </>
            ) : (
              <FieldError errors={[language.fieldState.error]} />
            )}
          </Field>
        </div>
      )}
    </SwitchRow>
  );
}
