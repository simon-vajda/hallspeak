import type { components } from '@hallspeak/contract/openapi';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { AiKeyForm } from '@/components/admin/ai-key-form';
import { AiKeyStatus } from '@/components/admin/ai-key-status';
import { ChannelChip } from '@/components/admin/channel-chips';
import { ProviderLink } from '@/components/admin/provider-link';
import { RemoveAiKeyDialog } from '@/components/admin/remove-ai-key-dialog';
import {
  AI_FEATURES,
  type AiFeature,
  featureChip,
  keyCheckQueryOptions,
  keyPanel,
} from '@/lib/ai-settings';

export function AiFeatureSettings({
  feature,
  settings,
}: {
  feature: AiFeature;
  settings: components['schemas']['AiSettings'];
}) {
  const [replacing, setReplacing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const { keySavedAt } = settings[feature];
  const query = useQuery(keyCheckQueryOptions(feature, keySavedAt));
  const check = { pending: query.isFetching, result: query.isError ? undefined : query.data };
  const panel = keyPanel({ keySavedAt, replacing, check });
  const chip = featureChip(keySavedAt, check);
  const { title, intro, charges, receives } = AI_FEATURES[feature];

  return (
    <section className="grid gap-5 rounded-lg bg-secondary p-panel lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-7.5">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h2 className="text-section">{title}</h2>
          {chip && <ChannelChip enabled={chip.ready}>{chip.label}</ChannelChip>}
        </div>
        <p className="mt-0.5 text-note text-pretty text-muted-foreground">{intro}</p>

        <div className="mt-4.5">
          {panel.view === 'form' || keySavedAt === null ? (
            <AiKeyForm
              feature={feature}
              replacing={panel.view === 'form' && panel.replacing}
              onDone={() => setReplacing(false)}
            />
          ) : (
            <AiKeyStatus
              feature={feature}
              status={panel.status}
              savedAt={keySavedAt}
              checkedAt={query.dataUpdatedAt}
              onCheckAgain={() => void query.refetch()}
              onReplace={() => setReplacing(true)}
              onRemove={() => setRemoving(true)}
            />
          )}
        </div>
      </div>

      <div className="flex flex-col gap-4 border-t border-border pt-4.5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6.5">
        <div>
          <h3 className="text-sm font-semibold">{charges.title}</h3>
          <p className="mt-0.5 mb-1.5 text-note text-pretty text-muted-foreground">
            {charges.text}
          </p>
          <ProviderLink {...charges.prices} />
        </div>
        <div>
          <h3 className="text-sm font-semibold">{receives}</h3>
          <p className="mt-0.5 text-note text-pretty text-muted-foreground">
            The audio of source channels, and the AI context of their events.
          </p>
        </div>
      </div>

      <RemoveAiKeyDialog feature={feature} open={removing} onOpenChange={setRemoving} />
    </section>
  );
}
