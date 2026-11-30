"use client";

import { useId } from "react";
import type { Precision } from "@/lib/dates";

export type DateState = { precision: Precision; value: string; approx: boolean };

/**
 * When it was, as exact as anyone knows: a day, a month, a year (maybe "around"), or unknown.
 * `value` is "2014-03-12", "2014-03" or "2014", ready for the server (lib/dates.ts parseDate).
 */
export function DateField({
  state,
  onChange,
  labels,
  compact = false,
}: {
  state: DateState;
  onChange: (state: DateState) => void;
  labels: { exact: string; month: string; year: string; around: string; noDate: string };
  compact?: boolean;
}) {
  const id = useId();
  const thisYear = new Date().getFullYear();
  const today = new Date().toISOString().slice(0, 10);

  function setPrecision(precision: Precision) {
    const year = state.value.slice(0, 4);
    const month = state.value.slice(5, 7) || "01";
    const day = state.value.slice(8, 10) || "01";
    const value =
      precision === "none" || !year
        ? ""
        : precision === "year"
          ? year
          : precision === "month"
            ? `${year}-${month}`
            : `${year}-${month}-${day}`;
    onChange({ precision, value, approx: precision === "year" ? state.approx : false });
  }

  const options: { key: Precision; label: string }[] = [
    { key: "day", label: labels.exact },
    { key: "month", label: labels.month },
    { key: "year", label: labels.year },
    { key: "none", label: labels.noDate },
  ];

  return (
    <div className="space-y-2">
      <div role="radiogroup" className={`flex flex-wrap gap-1 ${compact ? "text-xs" : "text-sm"}`}>
        {options.map((option) => (
          <button
            key={option.key}
            type="button"
            role="radio"
            aria-checked={state.precision === option.key}
            onClick={() => setPrecision(option.key)}
            className={`rounded-full border px-3 py-1 ${
              state.precision === option.key ? "border-ink bg-ink text-paper" : "border-line text-soft hover:text-ink"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
      {state.precision === "day" && (
        <input
          type="date"
          max={today}
          min="1800-01-01"
          value={state.value.length === 10 ? state.value : ""}
          onChange={(event) => onChange({ ...state, value: event.target.value })}
          className="field"
        />
      )}
      {state.precision === "month" && (
        <input
          type="month"
          max={today.slice(0, 7)}
          min="1800-01"
          value={state.value.length === 7 ? state.value : ""}
          onChange={(event) => onChange({ ...state, value: event.target.value })}
          className="field"
        />
      )}
      {state.precision === "year" && (
        <div className="flex items-center gap-3">
          <input
            type="number"
            inputMode="numeric"
            min={1800}
            max={thisYear}
            value={state.value.slice(0, 4)}
            onChange={(event) => onChange({ ...state, value: event.target.value.slice(0, 4) })}
            className="field max-w-32 tabular-nums"
            aria-label={labels.year}
          />
          <label htmlFor={`${id}-approx`} className="flex items-center gap-2 text-sm text-soft">
            <input
              id={`${id}-approx`}
              type="checkbox"
              checked={state.approx}
              onChange={(event) => onChange({ ...state, approx: event.target.checked })}
              className="h-4 w-4 accent-[var(--glow)]"
            />
            {labels.around}
          </label>
        </div>
      )}
    </div>
  );
}
