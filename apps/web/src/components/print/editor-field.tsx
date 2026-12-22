import { RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import { MICRO_LABEL } from '@/components/micro-label';
import { Field, FieldLabel, FieldTitle } from '@/components/ui/field';
import { FIELD_LABELS, type PrintField } from '@/lib/print/texts';

/** The frame every field of the editor shares: its label, its way back, its hint and warnings. */
export function EditorField({
  id,
  field,
  onActive,
  group = false,
  onPutBack,
  hint,
  warnings,
  children,
}: {
  /** Of the control. The label's, hint's and warnings' ids derive from it. */
  id: string;
  field: PrintField;
  onActive: (active: boolean) => void;
  /** The control is a set of inputs, which a single label cannot point at. */
  group?: boolean;
  /** Present only while the text differs from its original. */
  onPutBack?: () => void;
  hint: string | null;
  warnings: string[];
  children: ReactNode;
}) {
  const label = FIELD_LABELS[field];

  return (
    <Field
      className="gap-1"
      aria-labelledby={`${id}-label`}
      data-field={field}
      onFocus={() => onActive(true)}
      onBlur={() => onActive(false)}
    >
      <div className="flex min-h-6 items-center justify-between gap-3">
        {group ? (
          <FieldTitle id={`${id}-label`} className={MICRO_LABEL}>
            {label}
          </FieldTitle>
        ) : (
          <FieldLabel id={`${id}-label`} htmlFor={id} className={MICRO_LABEL}>
            {label}
          </FieldLabel>
        )}
        {onPutBack ? (
          <button
            type="button"
            onClick={onPutBack}
            aria-label={`Put back the original text: ${label}`}
            className="relative inline-flex cursor-pointer items-center gap-1.25 text-meta font-semibold underline-offset-4 after:absolute after:-inset-x-2 after:-inset-y-1.5 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
          >
            <RotateCcw className="size-3.25" aria-hidden />
            Put back
          </button>
        ) : null}
      </div>

      {children}

      <div id={`${id}-notes`} className="text-note">
        {hint ? <p className="mt-0.5 text-muted-foreground">{hint}</p> : null}
        {/* Mounted while empty: a live region that arrives with its text is not announced. */}
        <div role="status">
          {warnings.map((warning) => (
            <p
              key={warning}
              className="mt-1 rounded-sm bg-warn-muted px-3.5 py-2 break-words text-warn-on-muted"
            >
              {warning}
            </p>
          ))}
        </div>
      </div>
    </Field>
  );
}
