import { EyeOff } from 'lucide-react';
import { ListenerPageLink } from '@/components/speaker/listener-page-link';
import { cn } from '@/lib/utils';
import type { GuestAccess } from './speaker-studio-state';

export function GuestAccessLine({
  access,
  pin,
  slug,
  className,
}: {
  access: GuestAccess;
  pin: string;
  slug: string;
  className?: string;
}) {
  if (access === 'open') {
    return <ListenerPageLink pin={pin} slug={slug} className={className} />;
  }
  if (access === 'unknown') {
    return (
      <p aria-hidden className={cn('text-meta', className)}>
        &nbsp;
      </p>
    );
  }
  return (
    <p
      className={cn(
        'mx-auto flex w-fit items-center gap-1.5 text-meta font-semibold text-muted-foreground',
        className,
      )}
    >
      <EyeOff aria-hidden className="size-3.5" />
      Hidden from guests
    </p>
  );
}
