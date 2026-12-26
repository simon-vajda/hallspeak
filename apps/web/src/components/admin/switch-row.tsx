import { type ReactNode, useId } from 'react';
import { Field, FieldContent, FieldDescription, FieldTitle } from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';

/** One setting of a bordered panel; `children` are what the setting adds while it applies. */
export function SwitchRow({
  title,
  description,
  checked,
  onCheckedChange,
  disabled,
  children,
}: {
  title: string;
  description: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const titleId = useId();
  const descriptionId = useId();

  return (
    <div className="border-border px-4 py-3 not-first:border-t">
      <Field orientation="horizontal">
        <FieldContent>
          <FieldTitle id={titleId} className="text-sm font-semibold">
            {title}
          </FieldTitle>
          <FieldDescription id={descriptionId} className="text-note">
            {description}
          </FieldDescription>
        </FieldContent>
        <Switch
          size="lg"
          checked={checked}
          onCheckedChange={onCheckedChange}
          disabled={disabled}
          aria-labelledby={titleId}
          aria-describedby={descriptionId}
        />
      </Field>
      {children}
    </div>
  );
}
