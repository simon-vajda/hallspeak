import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const TONES = {
  neutral: 'bg-background text-muted-foreground',
  warn: 'bg-warn-muted text-warn-on-muted',
  destructive: 'bg-destructive-muted text-destructive',
} as const;

/** One remark that belongs to the control or the dialog around it, led by an icon. */
export function Callout({
  tone = 'neutral',
  icon,
  className,
  children,
}: {
  tone?: keyof typeof TONES;
  icon: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <p
      className={cn(
        'flex items-start gap-2 rounded-md px-3 py-2.5 text-note [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0',
        TONES[tone],
        className,
      )}
    >
      {icon}
      <span>{children}</span>
    </p>
  );
}
