"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type SelectFieldOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

type SelectFieldProps = {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectFieldOption[];
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
  contentClassName?: string;
};

const EMPTY_VALUE = "__select_field_empty__";

export function SelectField({
  value,
  onValueChange,
  options,
  placeholder = "Select an option",
  className = "h-10 w-full rounded-md border bg-background px-3 text-sm",
  ariaLabel,
  disabled = false,
  contentClassName,
}: SelectFieldProps) {
  const hasEmptyOption = options.some(option => option.value === "");
  const normalizedValue = value === "" && hasEmptyOption ? EMPTY_VALUE : value;

  return (
    <Select
      value={normalizedValue}
      onValueChange={next => onValueChange(next === EMPTY_VALUE ? "" : next)}
      disabled={disabled}
    >
      <SelectTrigger aria-label={ariaLabel} className={className}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className={contentClassName}>
        {options.map(option => (
          <SelectItem
            key={option.value || EMPTY_VALUE}
            value={option.value || EMPTY_VALUE}
            disabled={option.disabled}
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
