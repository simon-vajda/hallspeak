import type { AiTextState } from '@hallspeak/client-core/channel';
import type { AiTextStatus, StudioSettings } from '@hallspeak/contract/socket';
import { AiTextBox } from '@/components/ai-text-box';
import { MICRO_LABEL } from '@/components/micro-label';
import { Switch } from '@/components/ui/switch';
import { aiTextCopy, aiTextOffNote } from '@/lib/ai-text-copy';
import { languageName } from '@/lib/ai-text-setup';
import { cn } from '@/lib/utils';

const LABEL_TONES = {
  live: 'text-live-on-muted',
  neutral: 'text-muted-foreground',
  warn: 'text-warn-on-muted',
  destructive: 'text-destructive',
} as const;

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
  const changing = status?.state === 'translating';

  return (
    <section aria-label="AI text" className="rounded-lg bg-secondary p-5">
      <div className="flex items-center gap-3.5">
        <h2 className={cn('flex-1', MICRO_LABEL)}>AI text</h2>
        <span
          role="status"
          className={cn(
            'text-meta font-semibold',
            on ? LABEL_TONES[copy.tone] : 'text-muted-foreground',
          )}
        >
          {on ? copy.label : 'Off'}
        </span>
        <Switch size="lg" checked={on} onCheckedChange={onSwitch} aria-label="AI text" />
      </div>

      {on ? (
        <AiTextBox
          copy={copy}
          text={text}
          targetLanguage={setup.targetLanguage}
          starting={changing || status?.state === 'starting'}
          changing={changing}
        />
      ) : (
        <p className="mt-1.5 text-note text-muted-foreground">
          {aiTextOffNote(languageName(setup.targetLanguage))}
        </p>
      )}
    </section>
  );
}
