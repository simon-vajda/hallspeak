import type { AiTextState } from '@hallspeak/client-core/channel';
import { LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { AiTextColumn } from '@/components/ai-text-column';
import type { AiTextCopy } from '@/lib/ai-text-copy';
import { readAiTextOriginalShown, writeAiTextOriginalShown } from '@/lib/ai-text-preference';
import { languageName } from '@/lib/ai-text-setup';
import { cn } from '@/lib/utils';

const TONES = {
  live: { title: '', border: 'border-border', fault: '' },
  neutral: {
    title: '',
    border: 'border-foreground/22',
    fault: 'border-t border-border text-muted-foreground',
  },
  warn: {
    title: 'text-warn-on-muted',
    border: 'border-warn-border',
    fault: 'bg-warn-muted text-warn-on-muted',
  },
  destructive: {
    title: 'text-destructive',
    border: 'border-destructive-border',
    fault: 'bg-destructive-muted text-destructive',
  },
} as const;

/** One height for every state, so that the panels below stay where they are. */
const BODY = 'mt-3.5 h-66 lg:h-60';
const BODY_WITH_ORIGINAL = 'mt-3.5 h-92.5 lg:h-60';

/** The words of one translation as they arrive, or what is said in their place. */
export function AiTextBox({
  copy,
  text,
  targetLanguage,
  starting,
  changing,
}: {
  copy: Pick<AiTextCopy, 'tone' | 'empty' | 'fault'>;
  text: AiTextState;
  targetLanguage: string;
  /** Whether the first words are on their way. */
  starting: boolean;
  /** Whether more words are arriving, so that the last ones may still change. */
  changing: boolean;
}) {
  const [showOriginal, setShowOriginal] = useState(readAiTextOriginalShown);
  const body = showOriginal ? BODY_WITH_ORIGINAL : BODY;
  const textSize = showOriginal ? 'text-body-lg' : 'text-lg/normal lg:text-xl/normal';
  const tone = TONES[copy.tone];
  const hasText = [text.original, text.translation].some(
    ({ settled, tail }) => settled !== '' || tail !== '',
  );

  if (!hasText) {
    return (
      <div
        className={cn(
          body,
          'flex flex-col items-center justify-center gap-1 rounded-md border border-dashed p-6 text-center',
          tone.border,
        )}
      >
        <p className={cn('flex items-center gap-2.25 text-sm font-semibold', tone.title)}>
          {starting ? (
            <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />
          ) : null}
          {copy.empty.title}
        </p>
        <p className="max-w-95 text-pretty text-note text-muted-foreground">{copy.empty.note}</p>
      </div>
    );
  }

  return (
    <div className={cn(body, 'flex flex-col rounded-md bg-background')}>
      <div
        className={cn(
          'grid min-h-0 flex-1',
          showOriginal && 'grid-rows-2 lg:grid-cols-2 lg:grid-rows-1',
        )}
      >
        {showOriginal ? (
          <AiTextColumn
            heading="Original"
            label="Original text"
            language={text.language ?? undefined}
            text={text.original}
            textSize={textSize}
            changing={changing}
            className="border-b border-border lg:border-r lg:border-b-0"
          />
        ) : null}
        <AiTextColumn
          heading={languageName(targetLanguage)}
          label="Translation"
          language={targetLanguage}
          text={text.translation}
          textSize={textSize}
          changing={changing}
          action={
            <button
              type="button"
              className="relative z-10 -mx-2.5 min-h-touch shrink-0 cursor-pointer px-2.5 text-meta font-semibold text-muted-foreground hover:text-foreground hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 lg:min-h-0"
              onClick={() => {
                setShowOriginal(!showOriginal);
                writeAiTextOriginalShown(!showOriginal);
              }}
            >
              {showOriginal ? 'Hide original' : 'Show original'}
            </button>
          }
        />
      </div>
      <div aria-live="polite">
        {copy.fault ? (
          <p
            className={cn(
              'flex min-h-14.5 items-center rounded-b-md px-4 py-1.5 text-note leading-[1.4] lg:min-h-10.5',
              tone.fault,
            )}
          >
            <span>
              <strong className="font-semibold">{copy.fault.lead}</strong> {copy.fault.note}
            </span>
          </p>
        ) : null}
      </div>
    </div>
  );
}
