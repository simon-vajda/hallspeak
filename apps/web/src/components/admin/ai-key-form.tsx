import { apiProblemCode } from '@hallspeak/client-core/query-retry';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { AiKeyHeading } from '@/components/admin/ai-key-heading';
import { AiKeyNote } from '@/components/admin/ai-key-note';
import { MICRO_LABEL } from '@/components/micro-label';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  AI_FEATURES,
  type AiFeature,
  keySaveError,
  saveAiKey,
  storeAiSettings,
} from '@/lib/ai-settings';

/** Unmounting it is what clears the typed key, after a save as after a change of mind. */
export function AiKeyForm({
  feature,
  replacing,
  onDone,
}: {
  feature: AiFeature;
  replacing: boolean;
  onDone: () => void;
}) {
  const id = useId();
  const noteId = useId();
  const queryClient = useQueryClient();
  const [apiKey, setApiKey] = useState('');
  const save = useMutation({
    mutationFn: () => saveAiKey(feature, apiKey),
    onSuccess: (settings) => {
      storeAiSettings(queryClient, settings);
      onDone();
    },
  });
  const { provider, keys } = AI_FEATURES[feature];

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3.5">
      <Field className="gap-1.5">
        <AiKeyHeading feature={feature}>
          <FieldLabel htmlFor={id} className={MICRO_LABEL}>
            {provider} API key
          </FieldLabel>
        </AiKeyHeading>
        <Input
          id={id}
          type="password"
          autoComplete="off"
          value={apiKey}
          onChange={(event) => setApiKey(event.target.value)}
          placeholder={replacing ? 'Paste the new key' : `Paste the key from ${keys.label}`}
          aria-describedby={noteId}
          aria-invalid={save.isError || undefined}
          autoFocus={replacing}
          className="bg-background"
        />
        <FieldDescription id={noteId} className="text-meta leading-normal">
          {replacing
            ? 'The saved key stays in use until the new one is saved.'
            : 'It is stored on this server and never shown again.'}
        </FieldDescription>
        {save.isError && <FieldError>{keySaveError(apiProblemCode(save.error))}</FieldError>}
      </Field>

      <AiKeyNote feature={feature} />

      <div className="flex flex-wrap gap-2.5">
        {replacing && (
          <Button variant="outline" size="action" disabled={save.isPending} onClick={onDone}>
            Keep the saved key
          </Button>
        )}
        <Button type="submit" size="action" disabled={save.isPending || apiKey.trim() === ''}>
          {replacing ? 'Save new key' : 'Save key'}
        </Button>
      </div>
    </form>
  );
}
