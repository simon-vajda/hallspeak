import type { components } from '@hallspeak/contract/openapi';
import { EyeOff } from 'lucide-react';
import { type Ref, useId } from 'react';
import { OptionSelect } from '@/components/admin/option-select';
import { MICRO_LABEL } from '@/components/micro-label';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';

export function SourceChannelField({
  sources,
  field,
  error,
}: {
  sources: components['schemas']['AdminChannel'][];
  field: {
    ref: Ref<HTMLButtonElement>;
    value: number | null;
    onChange: (value: number) => void;
  };
  error: { message?: string } | undefined;
}) {
  const id = useId();

  return (
    <Field className="gap-1.5">
      <FieldLabel htmlFor={id} className={MICRO_LABEL}>
        Source channel
      </FieldLabel>
      <OptionSelect
        ref={field.ref}
        id={id}
        options={sources.map((source) => ({
          value: source.id,
          label: source.name,
          note: source.hidden && (
            <span className="flex items-center gap-1.25 text-meta text-muted-foreground">
              <EyeOff className="size-3.5" />
              Hidden
            </span>
          ),
        }))}
        value={field.value}
        onValueChange={field.onChange}
        placeholder="Choose a channel"
        invalid={error !== undefined}
      />
      <FieldError errors={[error]} />
    </Field>
  );
}
