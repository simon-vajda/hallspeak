import type { AiTextState } from '@hallspeak/client-core/channel';
import type { AiTextStatus, StudioSettings } from '@hallspeak/contract/socket';
import { LoaderCircle } from 'lucide-react';
import { MICRO_LABEL } from '@/components/micro-label';
import { AiTextColumn } from '@/components/speaker/ai-text-column';
import { Switch } from '@/components/ui/switch';
import { aiTextCopy, aiTextOffNote } from '@/lib/ai-text-copy';
import { languageName } from '@/lib/ai-text-setup';
import { cn } from '@/lib/utils';

const TONES = {
  live: {
    text: 'text-live-on-muted',
    title: '',
    border: 'border-border',
    note: 'border-transparent text-muted-foreground',
  },
  neutral: {
    text: 'text-muted-foreground',
    title: '',
    border: 'border-foreground/22',
    note: 'border-transparent bg-background',
  },
  warn: {
    text: 'text-warn-on-muted',
    title: 'text-warn-on-muted',
    border: 'border-warn-border',
    note: 'border-warn-border bg-warn-muted text-warn-on-muted',
  },
  destructive: {
    text: 'text-destructive',
    title: 'text-destructive',
    border: 'border-destructive-border',
    note: 'border-destructive-border bg-destructive-muted text-destructive',
  },
} as const;

/** One height for every state but off, so that the panels below stay where they are. */
const BODY = 'mt-3.5 h-124.25 lg:h-86.5';

export function AiTextPanel({
  setup,
  on,
  onSwitch,
  status,
  text,
}: {
  setup: NonNullable<StudioSettings['aiText']>;
  on: boolean;
  onSwitch: (on: boolean) => void;
  /** Null while the server has not said. */
  status: AiTextStatus | null;
  text: AiTextState;
}) {
  const copy = aiTextCopy(status, setup.sourceName);
  const tone = TONES[copy.tone];
  const language = languageName(setup.targetLanguage);
  const changing = status?.state === 'translating';
  const hasText = [text.original, text.translation].some(
    ({ settled, tail }) => settled !== '' || tail !== '',
  );

  return (
    <section aria-label="AI text" className="rounded-lg bg-secondary p-5">
      <div className="flex items-center gap-3.5">
        <h2 className={cn('flex-1', MICRO_LABEL)}>AI text</h2>
        <span
          role="status"
          className={cn('text-meta font-semibold', on ? tone.text : 'text-muted-foreground')}
        >
          {on ? copy.label : 'Off'}
        </span>
        <Switch size="lg" checked={on} onCheckedChange={onSwitch} aria-label="AI text" />
      </div>

      {on ? null : (
        <p className="mt-1.5 text-note text-muted-foreground">{aiTextOffNote(language)}</p>
      )}

      {on && !hasText ? (
        <div
          className={cn(
            BODY,
            'flex flex-col items-center justify-center gap-1 rounded-md border border-dashed p-6 text-center',
            tone.border,
          )}
        >
          <p className={cn('flex items-center gap-2.25 text-sm font-semibold', tone.title)}>
            {changing || status?.state === 'starting' ? (
              <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />
            ) : null}
            {copy.empty.title}
          </p>
          <p className="max-w-95 text-pretty text-note text-muted-foreground">{copy.empty.note}</p>
        </div>
      ) : null}

      {on && hasText ? (
        <div className={cn(BODY, 'flex flex-col gap-2')}>
          <div className="grid min-h-0 flex-1 grid-rows-2 rounded-md bg-background lg:grid-cols-2 lg:grid-rows-1">
            <AiTextColumn
              heading="Original"
              label="Original text"
              language={text.language ?? undefined}
              text={text.original}
              changing={changing}
            />
            <AiTextColumn
              heading={language}
              label="Translation"
              language={setup.targetLanguage}
              text={text.translation}
              changing={changing}
              className="border-t border-border lg:border-t-0 lg:border-l"
            />
          </div>
          <p
            aria-live="polite"
            className={cn(
              'flex min-h-14.5 items-center rounded-sm border px-3.5 py-1.5 text-note leading-[1.4] lg:min-h-10.5',
              tone.note,
            )}
          >
            <span>
              {copy.beside.lead === null ? null : (
                <strong className="font-semibold">{copy.beside.lead} </strong>
              )}
              {copy.beside.note}
            </span>
          </p>
        </div>
      ) : null}
    </section>
  );
}
