"use client";

import { useTranslations } from "next-intl";
import { useRef } from "react";
import { CalendarDays, X } from "lucide-react";
import { cn } from "@/lib/utils";

type Props = {
  // "YYYY-MM-DD" (what the API expects) or "" when no date is chosen
  value: string;
  onChange: (value: string) => void;
  // Shown when empty, and read out by screen readers
  label: string;
};

// "2026-12-10" -> "10/12/2026". Split by hand: new Date("2026-12-10") is
// midnight UTC and would show the day before in time zones behind UTC.
const toDisplay = (value: string) => {
  const [year, month, day] = value.split("-");
  return year && month && day ? `${day}/${month}/${year}` : "";
};

// A native <input type="date"> shows its date in the BROWSER's format
// (mm/dd/yyyy in an English browser), whatever the page language is.
// This shows DD/MM/YYYY itself and still opens the browser's own calendar.
export default function DateFilterInput({ value, onChange, label }: Props) {
  const tc = useTranslations("Dashboard.common");
  const inputRef = useRef<HTMLInputElement>(null);
  const display = toDisplay(value);

  const openPicker = () => {
    const input = inputRef.current;
    if (!input) return;
    try {
      input.showPicker();
    } catch {
      // Older browsers without showPicker(): at least move the focus there
      input.focus();
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={openPicker}
        aria-label={display ? `${label}: ${display}` : label}
        className={cn(
          "flex h-8 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-input bg-transparent px-2.5 py-1 text-start text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30",
          value && "pe-8"
        )}
      >
        {display ? (
          <span dir="ltr">{display}</span>
        ) : (
          <span className="text-muted-foreground">{label}</span>
        )}
        {!value && (
          <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
        )}
      </button>

      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label={tc("clearLabel", { label })}
          className="absolute end-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}

      {/* Holds the value and gives the calendar; never seen or tabbed to */}
      <input
        ref={inputRef}
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        tabIndex={-1}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
      />
    </div>
  );
}
