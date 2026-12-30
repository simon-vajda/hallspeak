import type { components } from '@hallspeak/contract/openapi';
import { Languages, type LucideIcon, Mic } from 'lucide-react';
import { useId } from 'react';
import { MICRO_LABEL } from '@/components/micro-label';
import { cn } from '@/lib/utils';

type ChannelKind = components['schemas']['AdminChannel']['kind'];

const KINDS: { value: ChannelKind; icon: LucideIcon; title: string; note: string }[] = [
  {
    value: 'interpreted',
    icon: Mic,
    title: 'Interpreter',
    note: 'A person speaks, from a speaker link.',
  },
  {
    value: 'ai_voice',
    icon: Languages,
    title: 'AI voice',
    note: 'AI translates another channel and speaks it.',
  },
];

export function ChannelKindField({
  value,
  onChange,
}: {
  value: ChannelKind;
  onChange: (kind: ChannelKind) => void;
}) {
  const name = useId();
  const noteId = useId();

  return (
    <fieldset aria-describedby={noteId} className="min-w-0">
      <legend className={cn(MICRO_LABEL, 'mb-1.5')}>Kind of channel</legend>
      <div className="grid grid-cols-2 gap-2">
        {KINDS.map(({ value: kind, icon: Icon, title, note }) => (
          <label
            key={kind}
            className="relative flex cursor-pointer flex-col gap-2 rounded-md bg-secondary px-3.5 py-3 ring-primary ring-inset hover:overlay has-checked:ring-2 has-focus-visible:outline-2 has-focus-visible:outline-ring has-focus-visible:outline-offset-2"
          >
            <input
              type="radio"
              name={name}
              value={kind}
              checked={value === kind}
              onChange={() => onChange(kind)}
              className="sr-only"
            />
            <Icon aria-hidden className="size-4.5" />
            <span>
              <span className="block text-sm font-semibold">{title}</span>
              <span className="block text-meta text-muted-foreground">{note}</span>
            </span>
          </label>
        ))}
      </div>
      <p id={noteId} className="mt-1.5 text-meta leading-normal text-muted-foreground">
        This is permanent once the channel exists.
      </p>
    </fieldset>
  );
}
