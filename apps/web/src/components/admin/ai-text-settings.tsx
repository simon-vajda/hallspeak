import type { components } from '@hallspeak/contract/openapi';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { AiKeyForm } from '@/components/admin/ai-key-form';
import { AiKeyStatus } from '@/components/admin/ai-key-status';
import { OptionSelect } from '@/components/admin/option-select';
import { RemoveAiKeyDialog } from '@/components/admin/remove-ai-key-dialog';
import { MICRO_LABEL } from '@/components/micro-label';
import { Field, FieldLabel } from '@/components/ui/field';
import { keyCheckQueryOptions, keyPanel, PROVIDER_NAMES } from '@/lib/ai-settings';

type AiTextProviderId = components['schemas']['AiTextProviderId'];

const PROVIDERS = (Object.entries(PROVIDER_NAMES) as [AiTextProviderId, string][]).map(
  ([value, label]) => ({ value, label }),
);

export function AiTextSettings({
  settings,
}: {
  settings: components['schemas']['AiSettings']['aiText'];
}) {
  const providerId = useId();
  const [provider, setProvider] = useState(settings.provider);
  const [replacing, setReplacing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const { keySavedAt } = settings;
  const check = useQuery(keyCheckQueryOptions(keySavedAt));
  const panel = keyPanel({
    keySavedAt,
    replacing,
    check: { pending: check.isFetching, result: check.isError ? undefined : check.data },
  });

  return (
    <section className="rounded-lg bg-secondary p-panel">
      <h2 className="text-section">AI text</h2>
      <p className="mt-0.5 text-note text-muted-foreground">
        Interpreters read what the speaker just said, in the original and in their own language.
      </p>

      <div className="mt-4.5 flex flex-col gap-3.5">
        <Field className="gap-1.5">
          <FieldLabel htmlFor={providerId} className={MICRO_LABEL}>
            Provider
          </FieldLabel>
          <OptionSelect
            id={providerId}
            options={PROVIDERS}
            value={provider}
            onValueChange={setProvider}
          />
        </Field>

        {panel.view === 'form' || keySavedAt === null ? (
          <AiKeyForm
            provider={provider}
            replacing={panel.view === 'form' && panel.replacing}
            onDone={() => setReplacing(false)}
          />
        ) : (
          <AiKeyStatus
            status={panel.status}
            provider={PROVIDER_NAMES[settings.provider]}
            savedAt={keySavedAt}
            checkedAt={check.dataUpdatedAt}
            onCheckAgain={() => void check.refetch()}
            onReplace={() => setReplacing(true)}
            onRemove={() => setRemoving(true)}
          />
        )}
      </div>

      <RemoveAiKeyDialog
        provider={PROVIDER_NAMES[settings.provider]}
        open={removing}
        onOpenChange={setRemoving}
      />
    </section>
  );
}
