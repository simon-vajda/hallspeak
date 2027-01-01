import type { components } from '@hallspeak/contract/openapi';
import { Info, KeyRound } from 'lucide-react';
import { type Control, useController } from 'react-hook-form';
import { $api } from '@/api/client';
import { AiSettingsLink } from '@/components/admin/ai-settings-link';
import { Callout } from '@/components/admin/callout';
import { LoadedSelectField } from '@/components/admin/loaded-select-field';
import { SourceChannelField } from '@/components/admin/source-channel-field';
import { SwitchRow } from '@/components/admin/switch-row';
import { AI_FEATURES } from '@/lib/ai-settings';
import { type AiTextAvailability, languageOptions } from '@/lib/ai-text-setup';
import type { ChannelFormValues } from '@/lib/channel-form';

type AdminChannel = components['schemas']['AdminChannel'];

export function AiTextFields({
  control,
  availability,
  sources,
}: {
  control: Control<ChannelFormValues>;
  availability: AiTextAvailability;
  sources: AdminChannel[];
}) {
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
          AI text needs a provider key. <AiSettingsLink />
        </Callout>
      )}
      {availability === 'no_source' && (
        <Callout icon={<Info aria-hidden />} className="mt-3">
          This event has no other channel to translate from. Add one for the original speech first.
        </Callout>
      )}

      {editing && (
        <div className="mt-3.5 flex flex-col gap-3">
          <SourceChannelField
            sources={sources}
            field={source.field}
            error={source.fieldState.error}
          />
          <LoadedSelectField
            label="Target language"
            noun={['language', 'languages']}
            from={AI_FEATURES.aiText.provider}
            field={language.field}
            error={language.fieldState.error}
            options={languageOptions(offered.data?.languages, language.field.value)}
            request={{
              loaded: offered.data !== undefined,
              failed: offered.isError && !offered.isFetching,
              retry: () => void offered.refetch(),
            }}
          />
        </div>
      )}
    </SwitchRow>
  );
}
