import { CircleHelp, Radio } from 'lucide-react';
import type { ReactNode } from 'react';
import { Callout } from '@/components/admin/callout';

/**
 * The line a destructive admin dialog gains when the thing it is about to take down is on
 * air, or when the poll cannot say whether it is. Its callers decide whether it appears at
 * all. The two tones are not interchangeable: `live` is a stated fact and carries the
 * destructive weight, `unknown` is the page reporting its own blind spot and must not look
 * like a confirmed broadcast.
 */
export function LiveWarning({
  tone = 'live',
  children,
}: {
  tone?: 'live' | 'unknown';
  children: ReactNode;
}) {
  const live = tone === 'live';

  return (
    <Callout
      tone={live ? 'destructive' : 'neutral'}
      icon={live ? <Radio aria-hidden /> : <CircleHelp aria-hidden />}
      className={live ? undefined : 'bg-secondary'}
    >
      {children}
    </Callout>
  );
}
