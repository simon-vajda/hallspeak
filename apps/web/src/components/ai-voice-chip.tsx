import { AI_VOICE_LABEL } from '@hallspeak/client-core/channel';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

/** Marks a channel whose voice is a machine's. A wash of `foreground`, so it reads on any card. */
export function AiVoiceChip({ className }: { className?: string }) {
  return (
    <Badge
      size="sm"
      variant="secondary"
      className={cn('bg-foreground/10 text-foreground dark:bg-foreground/15', className)}
    >
      {AI_VOICE_LABEL}
    </Badge>
  );
}
