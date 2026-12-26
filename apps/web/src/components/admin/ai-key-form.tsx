import { apiProblemCode } from '@hallspeak/client-core/query-retry';
import type { components } from '@hallspeak/contract/openapi';
import { useQueryClient } from '@tanstack/react-query';
import { Info } from 'lucide-react';
import { type FormEvent, useId, useState } from 'react';
import { $api } from '@/api/client';
import { Callout } from '@/components/admin/callout';
import { MICRO_LABEL } from '@/components/micro-label';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { keySaveError, PROVIDER_NAMES, storeAiSettings } from '@/lib/ai-settings';

/** Unmounting it is what clears the typed key, after a save as after a change of mind. */
export function AiKeyForm({
  provider,
  replacing,
  onDone,
}: {
  provider: components['schemas']['AiTextProviderId'];
  replacing: boolean;
  onDone: () => void;
}) {
  const id = useId();
  const noteId = useId();
  const queryClient = useQueryClient();
  const [apiKey, setApiKey] = useState('');
  const save = $api.useMutation('put', '/admin/ai-settings/ai-text', {
    onSuccess: (settings) => {
      storeAiSettings(queryClient, settings);
      onDone();
    },
  });
  const name = PROVIDER_NAMES[provider];

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({ body: { provider, apiKey } });
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3.5">
      <Field className="gap-1.5">
        <FieldLabel htmlFor={id} className={MICRO_LABEL}>
          API key
        </FieldLabel>
        <Input
          id={id}
          type="password"
          autoComplete="off"
          value={apiKey}
          onChange={(event) => setApiKey(event.target.value)}
          placeholder={replacing ? 'Paste the new key' : `Paste the key from your ${name} account`}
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

      {!replacing && (
        <Callout icon={<Info aria-hidden />}>
          With a key saved, this server sends {name} the audio of source channels and the context
          text of their events.
        </Callout>
      )}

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
