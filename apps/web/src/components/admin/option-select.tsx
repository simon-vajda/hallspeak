import type { ReactNode, Ref } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export interface SelectOption<Value> {
  value: Value;
  label: string;
  /** Shown beside the label in the list only. */
  note?: ReactNode;
  /** A second line in the list only. */
  detail?: string;
}

/** The select of an admin form on a filled panel, in the shape of the fields around it. */
export function OptionSelect<Value extends string | number>({
  ref,
  id,
  options,
  value,
  onValueChange,
  placeholder,
  disabled,
  invalid,
}: {
  /** Lets a form move focus here when the choice is missing. */
  ref?: Ref<HTMLButtonElement>;
  id: string;
  options: SelectOption<Value>[];
  value: Value | null;
  onValueChange: (value: Value) => void;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
}) {
  return (
    <Select
      items={options}
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (next !== null) {
          onValueChange(next);
        }
      }}
    >
      <SelectTrigger
        ref={ref}
        id={id}
        aria-invalid={invalid || undefined}
        className="w-full min-w-0 rounded-full border-border bg-background px-4 data-[size=default]:h-touch dark:bg-background"
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} className="p-1">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value} className="py-2 pr-9 pl-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate">{option.label}</span>
              {option.detail && (
                <span className="block text-meta whitespace-normal text-muted-foreground">
                  {option.detail}
                </span>
              )}
            </span>
            {option.note}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
