import { Plus, X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { EditorField } from '@/components/print/editor-field';
import type { PrintField, PrintLanguage } from '@/lib/print/texts';

export function LanguagesField({
  field,
  onActive,
  value,
  mark,
  changed,
  hint,
  warnings,
  onChange,
  onPutBack,
}: {
  field: PrintField;
  onActive: (active: boolean) => void;
  value: PrintLanguage[];
  /** What is printed after an AI voice. */
  mark: string;
  changed: boolean;
  hint: string | null;
  warnings: string[];
  onChange: (value: PrintLanguage[]) => void;
  onPutBack: () => void;
}) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const focusNext = useRef<number | null>(null);

  // Adding wants the new chip focused, and removing takes away the button that had the focus.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once the chips have changed
  useEffect(() => {
    if (focusNext.current === null) {
      return;
    }
    const inputs = list.current?.querySelectorAll('input') ?? [];
    const target =
      inputs[Math.min(focusNext.current, inputs.length - 1)] ??
      list.current?.querySelector<HTMLElement>('[data-add]');
    focusNext.current = null;
    target?.focus();
  }, [value.length]);

  return (
    <EditorField
      id={id}
      field={field}
      onActive={onActive}
      group
      hint={hint}
      warnings={warnings}
      onPutBack={
        changed
          ? () => {
              onPutBack();
              list.current?.querySelector<HTMLElement>('[data-add]')?.focus();
            }
          : undefined
      }
    >
      <div ref={list} className="flex flex-wrap gap-2">
        {value.map(({ name, aiVoice }, index) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: a name changes as it is typed
            key={index}
            className="inline-flex h-touch max-w-full items-center rounded-full border-2 border-transparent bg-secondary pl-3.5 focus-within:border-primary focus-within:bg-card dark:bg-input/30"
          >
            <input
              type="text"
              aria-label={`Language ${index + 1}`}
              aria-describedby={aiVoice ? `${id}-mark-${index} ${id}-notes` : `${id}-notes`}
              value={name}
              size={Math.max(name.length, 4)}
              onChange={(event) =>
                onChange(
                  value.map((old, at) =>
                    at === index ? { ...old, name: event.target.value } : old,
                  ),
                )
              }
              className="h-full max-w-55 min-w-6 scroll-my-12 bg-transparent text-base font-semibold outline-none field-sizing-content md:text-sm"
            />
            {aiVoice ? (
              <span
                id={`${id}-mark-${index}`}
                className="ml-2 max-w-30 truncate text-meta text-muted-foreground"
              >
                {mark}
              </span>
            ) : null}
            <button
              type="button"
              aria-label={`Leave out ${name.trim() || 'this language'}`}
              onClick={() => {
                focusNext.current = index;
                onChange(value.filter((_, at) => at !== index));
              }}
              className="grid h-full w-touch shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-2 lg:w-action focus-visible:outline-ring focus-visible:-outline-offset-2"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </span>
        ))}
        <button
          type="button"
          data-add
          onClick={() => {
            focusNext.current = value.length;
            onChange([...value, { name: '', aiVoice: false }]);
          }}
          className="inline-flex h-touch cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-border pr-4 pl-3.25 text-note font-semibold hover:overlay-strong focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <Plus className="size-3.5" aria-hidden />
          Add
        </button>
      </div>
    </EditorField>
  );
}
