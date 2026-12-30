import { RefreshCw } from 'lucide-react';
import { type ReactNode, type Ref, useId } from 'react';
import { OptionSelect, type SelectOption } from '@/components/admin/option-select';
import { MICRO_LABEL } from '@/components/micro-label';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';

/** A choice from a list that has to be fetched first, with its three states. */
export function LoadedSelectField({
  label,
  controls,
  noun,
  from,
  field,
  error,
  options,
  request,
}: {
  label: string;
  /** Shown between the label and the list. */
  controls?: ReactNode;
  /** What the list holds, singular and plural. */
  noun: [one: string, many: string];
  /** Who the list comes from, when it is not this server. */
  from?: string;
  field: {
    ref: Ref<HTMLButtonElement>;
    value: string | null;
    onChange: (value: string) => void;
  };
  error: { message?: string } | undefined;
  options: SelectOption<string>[];
  request: { loaded: boolean; failed: boolean; retry: () => void };
}) {
  const id = useId();
  const [one, many] = noun;
  const unavailable = `${many.charAt(0).toUpperCase()}${many.slice(1)} unavailable`;

  return (
    <Field className="gap-1.5">
      <FieldLabel htmlFor={id} className={MICRO_LABEL}>
        {label}
      </FieldLabel>
      {controls}
      <OptionSelect
        ref={field.ref}
        id={id}
        options={options}
        value={field.value}
        onValueChange={field.onChange}
        placeholder={
          request.failed ? unavailable : request.loaded ? `Choose a ${one}` : `Loading ${many}…`
        }
        disabled={!request.loaded}
        invalid={error !== undefined}
      />
      {request.failed ? (
        <>
          <FieldError>
            Could not load the {many}
            {from && ` from ${from}`}. Nothing was changed.
          </FieldError>
          <Button
            variant="outline"
            size="action-sm"
            onClick={request.retry}
            className="mt-1 w-auto! self-start"
          >
            <RefreshCw />
            Try again
          </Button>
        </>
      ) : (
        <FieldError errors={[error]} />
      )}
    </Field>
  );
}
