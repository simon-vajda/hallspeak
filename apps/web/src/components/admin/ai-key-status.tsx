import { KeyRound, LoaderCircle, RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MICRO_LABEL } from '@/components/micro-label';
import { Button } from '@/components/ui/button';
import { type KeyPanel, keyStatusCopy } from '@/lib/ai-settings';
import { cn } from '@/lib/utils';

export function AiKeyStatus({
  status,
  provider,
  savedAt,
  checkedAt,
  onCheckAgain,
  onReplace,
  onRemove,
}: {
  status: Extract<KeyPanel, { view: 'saved' }>['status'];
  provider: string;
  savedAt: number;
  checkedAt: number;
  onCheckAgain: () => void;
  onReplace: () => void;
  onRemove: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const { title, note } = keyStatusCopy(status, provider, { savedAt, checkedAt, now });

  return (
    <div className="flex flex-col gap-2.5">
      <span className={MICRO_LABEL}>API key</span>
      <div className="flex flex-wrap items-center gap-3.5">
        <span
          aria-hidden="true"
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-background"
        >
          {status === 'checking' ? (
            <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" />
          ) : (
            <KeyRound className="size-5" />
          )}
        </span>
        <div role="status" className="min-w-0 flex-[1_1_12.5rem]">
          <p className="font-semibold">{title}</p>
          <p
            className={cn(
              'text-note',
              status === 'rejected' ? 'text-destructive' : 'text-muted-foreground',
            )}
          >
            {note}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button variant="outline" size="action" onClick={onReplace}>
            Replace key
          </Button>
          <Button variant="destructive" size="action" onClick={onRemove}>
            <Trash2 />
            Remove key
          </Button>
        </div>
      </div>
      {status === 'unchecked' && (
        <Button variant="outline" size="action" onClick={onCheckAgain} className="self-start">
          <RefreshCw />
          Check again
        </Button>
      )}
    </div>
  );
}
