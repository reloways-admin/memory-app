"use client";

import { useEffect, useRef, useState } from "react";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/**
 * Choosing a year (components/years/YearList.tsx): a sheet from the bottom on a phone, a small window on
 * a computer. The year with − and +, and its decades to jump. Choosing only changes the list: nothing
 * is sent from here.
 */
export function YearSheet({
  lang,
  start,
  now,
  fromDecade,
  onUse,
  onClose,
}: {
  lang: Lang;
  start: number;
  now: number | null;
  fromDecade: number;
  onUse: (year: number) => void;
  onClose: () => void;
}) {
  const t = MESSAGES[lang];
  const y = t.years;
  const last = new Date().getFullYear();
  const [year, setYear] = useState(start);
  const panel = useRef<HTMLDivElement>(null);
  const decades: number[] = [];
  for (let decade = fromDecade; decade <= Math.floor(last / 10) * 10; decade += 10) decades.push(decade);

  // The page behind holds still while the sheet is open; Escape closes it.
  useEffect(() => {
    const root = document.documentElement;
    const was = root.style.overflow;
    root.style.overflow = "hidden";
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = was;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const step = (by: number) => setYear((value) => Math.min(last, Math.max(1850, value + by)));
  const round = "grid size-14 place-items-center rounded-full bg-raised text-2xl font-medium text-ink hover:bg-line disabled:opacity-40";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center" role="presentation">
      <button type="button" aria-label={t.common.close} onClick={onClose} className="sheet-fade absolute inset-0 bg-black/40" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={y.sheetTitle}
        tabIndex={-1}
        className="sheet-up relative w-full max-w-md rounded-t-[24px] bg-card px-5 pb-[calc(env(safe-area-inset-bottom,0px)+24px)] pt-3 shadow-2xl outline-none md:rounded-[24px] md:pb-6"
      >
        <div aria-hidden="true" className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line md:hidden" />
        <h2 className="font-display text-3xl font-medium">{y.sheetTitle}</h2>
        {now !== null && <p className="mt-1 text-sm text-soft">{y.sheetNow(now)}</p>}
        <div className="mt-5 rounded-[18px] p-4 ring-1 ring-line">
          {/* As numbers read: smaller on the left, larger on the right, in every language. */}
          <div dir="ltr" className="flex items-center justify-between gap-3">
            <button type="button" className={round} onClick={() => step(-1)} aria-label={`${year - 1}`} disabled={year <= 1850}>
              −
            </button>
            <output aria-live="polite" className="font-display text-5xl font-medium tabular-nums">
              {year}
            </output>
            <button type="button" className={round} onClick={() => step(1)} aria-label={`${year + 1}`} disabled={year >= last}>
              +
            </button>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {decades.map((decade) => {
              const on = Math.floor(year / 10) * 10 === decade;
              return (
                <button
                  key={decade}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setYear(Math.min(last, decade + (on ? 0 : 5)))}
                  className={`rounded-full px-3.5 py-2 text-sm font-medium ring-1 ${on ? "bg-ink text-paper ring-ink" : "bg-card text-ink ring-line hover:ring-ink/40"}`}
                >
                  {y.decade(decade)}
                </button>
              );
            })}
          </div>
        </div>
        <button type="button" onClick={() => onUse(year)} className="btn-primary mt-5 w-full rounded-full px-5 py-3.5 text-base font-medium">
          {y.use(year)}
        </button>
        <button type="button" onClick={onClose} className="mt-2 w-full rounded-full px-5 py-3 text-base font-medium text-soft hover:text-ink">
          {t.common.cancel}
        </button>
        <p className="mt-2 text-center text-xs text-faint">{y.later}</p>
      </div>
    </div>
  );
}
