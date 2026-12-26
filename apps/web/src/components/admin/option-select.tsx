import type { ReactNode } from 'react';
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
}

/** The select of an admin form on a filled panel, in the shape of the fields around it. */
export function OptionSelect<Value extends string | number>({
  id,
  options,
  value,
  onValueChange,
  placeholder,
  disabled,
  invalid,
  describedBy,
}: {
  id: string;
  options: SelectOption<Value>[];
  value: Value | null;
  onValueChange: (value: Value) => void;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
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
        id={id}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className="w-full min-w-0 rounded-full border-border bg-background px-4 data-[size=default]:h-touch dark:bg-background"
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} className="p-1">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value} className="py-2 pr-9 pl-3">
            <span className="flex-1 truncate">{option.label}</span>
            {option.note}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
