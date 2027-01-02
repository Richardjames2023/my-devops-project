"use client";

import { format, parseISO } from "date-fns";
import { CalendarDays } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type DatePickerProps = {
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  disabledBeforeToday?: boolean;
  className?: string;
};

export function DatePicker({ value, onValueChange, placeholder = "Choose a date", disabledBeforeToday = false, className }: DatePickerProps) {
  const selected = value ? parseISO(value) : undefined;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={cn("flex h-10 w-full items-center justify-between gap-2 rounded-md border bg-background px-3 text-left text-sm shadow-sm transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D62F1]/40", !value && "text-muted-foreground", className)}>
          <span>{selected ? format(selected, "dd MMM yyyy") : placeholder}</span>
          <CalendarDays className="h-4 w-4 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <Calendar mode="single" selected={selected} onSelect={date => onValueChange(date ? format(date, "yyyy-MM-dd") : "")}
          disabled={disabledBeforeToday ? [{ before: today }] : undefined} initialFocus />
      </PopoverContent>
    </Popover>
  );
}
