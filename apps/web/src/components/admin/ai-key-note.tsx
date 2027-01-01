import { Info } from 'lucide-react';
import { Callout } from '@/components/admin/callout';
import { AI_FEATURES, type AiFeature } from '@/lib/ai-settings';

/** What to watch out for with this provider's keys, whether or not one is saved. */
export function AiKeyNote({ feature }: { feature: AiFeature }) {
  const { keyNote } = AI_FEATURES[feature];
  return keyNote === null ? null : <Callout icon={<Info aria-hidden />}>{keyNote}</Callout>;
}
