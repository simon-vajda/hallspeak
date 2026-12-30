import type { ReactNode } from 'react';
import { LiveBadge } from '@/components/live-badge';
import type { StudioBadge } from '@/lib/studio-access';
import { cn } from '@/lib/utils';

export function StudioTitle({
  eventName,
  name,
  badge,
  children,
  className,
}: {
  eventName: string;
  name: string;
  badge: StudioBadge;
  /** Under the channel name. */
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex w-full min-w-0 flex-col items-center text-center', className)}>
      <LiveBadge live={badge.live} showDot={badge.showDot} label={badge.label} />
      <p className="mt-4 max-w-full wrap-break-word text-body-lg text-muted-foreground lg:mt-3.5 lg:text-xl">
        {eventName}
      </p>
      <h1 className="mt-1 max-w-full wrap-break-word text-screen lg:mt-1.5 lg:text-hero">{name}</h1>
      {children}
    </div>
  );
}
