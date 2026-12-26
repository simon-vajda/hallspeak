import type { AiTextColumnState } from '@hallspeak/client-core/channel';
import { ArrowDown } from 'lucide-react';
import { useRef } from 'react';
import { Button } from '@/components/ui/button';
import { useFollowScroll } from '@/lib/follow-scroll';
import { cn } from '@/lib/utils';

export function AiTextColumn({
  heading,
  label,
  language,
  text,
  changing,
  className,
}: {
  heading: string;
  label: string;
  language: string | undefined;
  text: AiTextColumnState;
  /** Whether more words are arriving, so that the last ones may still change. */
  changing: boolean;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const { following, onScroll, toLatest } = useFollowScroll(box, text);

  return (
    <div className={cn('relative flex min-h-0 min-w-0 flex-col py-3.5 pr-1.5 pl-4', className)}>
      <h3 className="text-meta font-semibold text-muted-foreground">{heading}</h3>
      <div
        ref={box}
        role="log"
        // Read out loud, the text would talk over the speaker the interpreter is listening to.
        aria-live="off"
        aria-label={label}
        lang={language}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a keyboard has to be able to scroll it
        tabIndex={0}
        onScroll={onScroll}
        className={cn(
          'mt-1.5 min-h-0 flex-1 overflow-y-auto rounded-sm scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent focus-visible:outline-2 focus-visible:outline-ring',
          following && 'mask-t-from-[calc(100%-1.625rem)]',
        )}
      >
        <div className="flex min-h-full flex-col justify-end pr-2.5">
          <p className="wrap-break-word whitespace-pre-line text-body-lg">
            {text.settled}
            <span className={cn(changing && 'text-muted-foreground')}>{text.tail}</span>
          </p>
        </div>
      </div>
      {following ? null : (
        <div className="pointer-events-none absolute inset-x-0 bottom-3.5 flex justify-center">
          <Button
            size="action-sm"
            className="pointer-events-auto"
            onClick={() => {
              toLatest();
              box.current?.focus({ preventScroll: true });
            }}
          >
            <ArrowDown />
            Latest
          </Button>
        </div>
      )}
    </div>
  );
}
