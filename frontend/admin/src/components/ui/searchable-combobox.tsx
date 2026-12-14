"use client";

import { useMemo, useState } from "react";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type SearchableComboboxOption = { value: string; label: string; keywords?: string };

type SearchableComboboxProps = {
  value: string;
  onValueChange: (value: string) => void;
  options: SearchableComboboxOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  className?: string;
  disabled?: boolean;
};

export function SearchableCombobox({
  value, onValueChange, options, placeholder = "Select an option",
  searchPlaceholder = "Search...", emptyMessage = "No results found.",
  className, disabled = false,
}: SearchableComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = options.find(option => option.value === value);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return options;
    return options.filter(option => `${option.label} ${option.keywords ?? ""}`.toLowerCase().includes(needle));
  }, [options, query]);

  return (
    <Popover open={open} onOpenChange={next => { setOpen(next); if (!next) setQuery(""); }}>
      <PopoverTrigger asChild>
        <button type="button" disabled={disabled} aria-expanded={open}
          className={cn("flex h-10 w-full items-center justify-between gap-2 rounded-md border bg-background px-3 text-left text-sm text-foreground shadow-sm outline-none transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-[#0D62F1]/40 disabled:cursor-not-allowed disabled:opacity-50", className)}>
          <span className={cn("min-w-0 truncate", !selected && "text-muted-foreground")}>{selected?.label ?? placeholder}</span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] min-w-[260px] p-0">
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input autoFocus value={query} onChange={event => setQuery(event.target.value)}
            placeholder={searchPlaceholder} className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
        </div>
        <div className="max-h-64 overflow-y-auto p-1">
          {filtered.length ? filtered.map(option => (
            <button key={option.value} type="button" onClick={() => { onValueChange(option.value); setOpen(false); setQuery(""); }}
              className="flex w-full items-center gap-2 rounded-sm px-2.5 py-2 text-left text-sm outline-none hover:bg-accent focus:bg-accent">
              <Check className={cn("h-4 w-4 shrink-0", value === option.value ? "opacity-100 text-[#0D62F1]" : "opacity-0")} />
              <span className="min-w-0 truncate">{option.label}</span>
            </button>
          )) : <p className="px-3 py-6 text-center text-sm text-muted-foreground">{emptyMessage}</p>}
        </div>
      </PopoverContent>
    </Popover>
  );
}
