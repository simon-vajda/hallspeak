import { OctagonX, RefreshCw, TriangleAlert, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ControlMessage as Message } from '@/lib/voice-copy';

const TONES = {
  warn: 'border-warn-border bg-warn-muted text-warn-on-muted',
  destructive: 'border-destructive-border bg-destructive-muted text-destructive',
} as const;

/** The one reading under the mute target. It holds its height, so the page does not jump. */
export function ControlMessage({ message, lost }: { message: Message; lost: boolean }) {
  const { tone, title, note } = message;
  const Icon = lost ? WifiOff : tone === 'warn' ? TriangleAlert : OctagonX;

  return (
    <div role="status" className="flex min-h-26 w-full flex-col justify-center">
      {tone === 'plain' ? (
        <div className="flex flex-col items-center text-center">
          <p className="text-balance text-section">{title}</p>
          <p className="mt-1 max-w-77.5 text-pretty text-note text-muted-foreground">{note}</p>
        </div>
      ) : (
        <div className={cn('flex gap-3.5 rounded-lg border p-4', TONES[tone])}>
          <Icon aria-hidden className="mt-0.5 size-5 shrink-0 stroke-[2.25]" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{title}</p>
            <p className="mt-0.5 text-pretty text-note text-foreground">{note}</p>
            {lost ? (
              <Button
                variant="outline"
                size="action"
                className="mt-3 text-foreground"
                onClick={() => window.location.reload()}
              >
                <RefreshCw aria-hidden />
                Reconnect
              </Button>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
