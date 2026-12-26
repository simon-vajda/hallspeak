import type { AiTextColumnState } from '@hallspeak/client-core/channel';
import { ArrowDown } from 'lucide-react';
import { memo, type ReactNode, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { useArrivingWords } from '@/lib/arriving-words';
import { useFollowScroll } from '@/lib/follow-scroll';
import { numberRanges } from '@/lib/number-ranges';
import { cn } from '@/lib/utils';

/** Only paint: anything that took room would move the lines while they are being read. */
const NumbersMarked = memo(function NumbersMarked({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let end = 0;
  for (const range of numberRanges(text)) {
    parts.push(
      text.slice(end, range.start),
      <mark
        key={range.start}
        className="rounded-xs bg-number-muted box-decoration-clone text-inherit ring-2 ring-number-muted"
      >
        {text.slice(range.start, range.end)}
      </mark>,
    );
    end = range.end;
  }
  return [...parts, text.slice(end)];
});

export function AiTextColumn({
  heading,
  label,
  language,
  text,
  textSize,
  changing,
  action,
  className,
}: {
  heading: string;
  label: string;
  language: string | undefined;
  text: AiTextColumnState;
  textSize: string;
  /** Whether more words are arriving, so that the last ones may still change. */
  changing: boolean;
  /** At the end of the heading line. */
  action?: ReactNode;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const { following, onScroll, toLatest } = useFollowScroll(box, text);
  const { before, words } = useArrivingWords(text);

  return (
    <div
      className={cn('relative flex min-h-0 min-w-0 flex-col pt-2.5 pr-1.5 pb-3 pl-4', className)}
    >
      <div className="flex h-5 items-center justify-between gap-3 pr-1.5">
        <h3 className="truncate text-meta font-semibold text-muted-foreground">{heading}</h3>
        {action}
      </div>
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
          <p className={cn('wrap-break-word whitespace-pre-line', textSize)}>
            <NumbersMarked text={before} />
            {words.map(({ index, text: word, final, delayMs }) => (
              <span
                key={index}
                className={cn(
                  'transition-colors duration-300 motion-reduce:transition-none',
                  delayMs !== null && 'fill-mode-backwards motion-safe:animate-in fade-in-0',
                  changing && !final && 'text-muted-foreground',
                )}
                style={delayMs ? { animationDelay: `${delayMs}ms` } : undefined}
              >
                <NumbersMarked text={word} />
              </span>
            ))}
          </p>
        </div>
      </div>
      {following ? null : (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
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
