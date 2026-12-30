import type { components } from '@hallspeak/contract/openapi';
import { Info } from 'lucide-react';
import { useEffect } from 'react';
import { type Control, useController } from 'react-hook-form';
import { $api } from '@/api/client';
import { Callout } from '@/components/admin/callout';
import { LoadedSelectField } from '@/components/admin/loaded-select-field';
import { SourceChannelField } from '@/components/admin/source-channel-field';
import { MICRO_LABEL } from '@/components/micro-label';
import { AI_FEATURES } from '@/lib/ai-settings';
import { languageOptions } from '@/lib/ai-text-setup';
import { voiceOptions } from '@/lib/ai-voice-setup';
import type { ChannelFormValues } from '@/lib/channel-form';
import { cn } from '@/lib/utils';

export function AiVoiceFields({
  control,
  sources,
  sourceGone,
  hasKey,
}: {
  control: Control<ChannelFormValues>;
  sources: components['schemas']['AdminChannel'][];
  /** The channel had a source, and it has been deleted. */
  sourceGone: boolean;
  /** Without one the provider cannot be asked for its voices. */
  hasKey: boolean;
}) {
  const source = useController({ control, name: 'aiVoice.sourceChannelId' });
  const language = useController({ control, name: 'aiVoice.targetLanguage' });
  const own = useController({ control, name: 'aiVoice.own' });
  const preset = useController({ control, name: 'aiVoice.preset' });
  const languages = $api.useQuery(
    'get',
    '/admin/ai-settings/ai-voice/languages',
    {},
    { retry: false, staleTime: Number.POSITIVE_INFINITY },
  );
  const voices = $api.useQuery(
    'get',
    '/admin/ai-settings/ai-voice/voices',
    {},
    { enabled: hasKey, retry: false, staleTime: Number.POSITIVE_INFINITY },
  );
  const first = voices.data?.voices[0]?.id;
  const { value: chosen, onChange: choose } = preset.field;
  useEffect(() => {
    if (chosen === null && first !== undefined) {
      choose(first);
    }
  }, [chosen, first, choose]);

  const kinds = (
    <fieldset aria-label="Voice" className="flex gap-0.75 rounded-full bg-secondary p-0.75">
      {[
        { value: false, label: 'Preset voice' },
        { value: true, label: 'Speaker’s own voice' },
      ].map(({ value, label }) => (
        <button
          key={label}
          type="button"
          aria-pressed={own.field.value === value}
          onClick={() => own.field.onChange(value)}
          className={cn(
            'min-h-touch flex-1 cursor-pointer rounded-full px-2.5 text-note font-semibold ring-inset focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 lg:min-h-action',
            own.field.value === value
              ? 'bg-card text-foreground ring-2 ring-primary'
              : 'text-muted-foreground hover:overlay-strong',
          )}
        >
          {label}
        </button>
      ))}
    </fieldset>
  );

  return (
    <>
      <SourceChannelField
        sources={sources}
        field={source.field}
        error={
          source.fieldState.error ??
          (sourceGone && source.field.value === null
            ? {
                message:
                  'The source was deleted. This voice stays off air until you choose another.',
              }
            : undefined)
        }
      />
      <LoadedSelectField
        label="Target language"
        noun={['language', 'languages']}
        field={language.field}
        error={language.fieldState.error}
        options={languageOptions(languages.data?.languages, language.field.value)}
        request={{
          loaded: languages.data !== undefined,
          failed: languages.isError && !languages.isFetching,
          retry: () => void languages.refetch(),
        }}
      />
      {own.field.value ? (
        <div className="flex flex-col gap-1.5">
          <span className={MICRO_LABEL}>Voice</span>
          {kinds}
          <Callout tone="warn" icon={<Info aria-hidden />}>
            The AI imitates whoever speaks on the source channel. Make sure they have agreed to it.
          </Callout>
        </div>
      ) : (
        <LoadedSelectField
          label="Voice"
          controls={kinds}
          noun={['voice', 'voices']}
          from={AI_FEATURES.aiVoice.provider}
          field={preset.field}
          error={preset.fieldState.error}
          options={voiceOptions(voices.data?.voices, preset.field.value)}
          request={{
            loaded: voices.data !== undefined || !hasKey,
            failed: voices.isError && !voices.isFetching,
            retry: () => void voices.refetch(),
          }}
        />
      )}
    </>
  );
}
