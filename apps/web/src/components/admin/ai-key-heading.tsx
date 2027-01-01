import type { ReactNode } from 'react';
import { ProviderLink } from '@/components/admin/provider-link';
import { AI_FEATURES, type AiFeature } from '@/lib/ai-settings';

/** The name of the key, beside a link to the page where its provider makes one. */
export function AiKeyHeading({ feature, children }: { feature: AiFeature; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      {children}
      <ProviderLink {...AI_FEATURES[feature].keys} />
    </div>
  );
}
