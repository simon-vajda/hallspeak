import { useId, useRef } from 'react';
import { EditorField } from '@/components/print/editor-field';
import { Textarea } from '@/components/ui/textarea';
import type { PrintField } from '@/lib/print/texts';

export function TextField({
  field,
  onActive,
  value,
  changed,
  hint = null,
  warnings,
  onChange,
  onPutBack,
}: {
  field: PrintField;
  onActive: (active: boolean) => void;
  value: string;
  changed: boolean;
  hint?: string | null;
  warnings: string[];
  onChange: (value: string) => void;
  onPutBack: () => void;
}) {
  const id = useId();
  const input = useRef<HTMLTextAreaElement>(null);

  return (
    <EditorField
      id={id}
      field={field}
      onActive={onActive}
      hint={hint}
      warnings={warnings}
      onPutBack={
        changed
          ? () => {
              onPutBack();
              // The button pressed is about to go, and would take the focus with it.
              input.current?.focus();
            }
          : undefined
      }
    >
      <Textarea
        ref={input}
        id={id}
        rows={value.split('\n').length}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-describedby={`${id}-notes`}
        className="max-h-80 min-h-touch scroll-my-12 resize-y rounded-md bg-secondary px-4 py-2.5 leading-normal supports-[field-sizing:content]:resize-none"
      />
    </EditorField>
  );
}
