import { OctagonX } from 'lucide-react';
import { type BroadcastFailure, broadcastFailureCopy } from '@/lib/broadcast-failure-copy';
import { cn } from '@/lib/utils';

/**
 * An alert rather than a polite region: pre-flight mounts together with this text, and a polite
 * region that mounts already holding its text is not announced.
 */
export function BroadcastFailureAlert({
  failure,
  className,
}: {
  failure: BroadcastFailure;
  className?: string;
}) {
  const { title, note } = broadcastFailureCopy(failure);
  return (
    <section
      role="alert"
      className={cn(
        'flex gap-3.5 rounded-lg border border-destructive-border bg-destructive-muted p-4 text-destructive sm:items-center sm:gap-4 sm:pr-4.5 sm:pl-5',
        className,
      )}
    >
      <OctagonX aria-hidden className="mt-0.5 size-5 shrink-0 stroke-[2.25] sm:mt-0" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-sm">{title}</p>
        <p className="mt-0.5 text-note text-muted-foreground">{note}</p>
      </div>
    </section>
  );
}
