import type { ReactNode } from "react";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/** The steps a big import goes through, in order. */
export type StepKey = "upload" | "look" | "addresses" | "places" | "you";

/** Only the steps this place has: the AI's (looking, places) when it is on, addresses with a map service. */
export function importSteps(aiOn: boolean, geoOn: boolean): StepKey[] {
  const steps: StepKey[] = ["upload"];
  if (aiOn) steps.push("look");
  if (geoOn) steps.push("addresses");
  if (aiOn) steps.push("places");
  steps.push("you");
  return steps;
}

/**
 * Where a big import stands, the same on the page that brings the photos in and on "To review":
 * "Step 2 of 5", what happens in it and how far it is, the whole way as one bar, and below, what
 * the person can do now. So nobody has to guess whether to wait or to act.
 */
export function StepsCard({
  lang,
  steps,
  current,
  progress,
  working,
  title,
  what,
  children,
}: {
  lang: Lang;
  steps: StepKey[];
  current: StepKey;
  /** How far the current step is; none for the last one. */
  progress?: { done: number; all: number } | null;
  /** Something is running now (a soft pulse by the title). */
  working: boolean;
  title?: string;
  what?: ReactNode;
  children?: ReactNode;
}) {
  const m = MESSAGES[lang].import.steps;
  const index = Math.max(0, steps.indexOf(current));
  const share = current === "you" ? 1 : progress && progress.all > 0 ? Math.min(1, Math.max(0, progress.done / progress.all)) : 0;
  return (
    <section aria-live="polite" className="rounded-[24px] bg-card p-5 shadow-[var(--shadow)] ring-1 ring-line md:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-xs font-semibold tracking-[0.12em] text-soft uppercase rtl:text-sm rtl:tracking-normal">{m.of(index + 1, steps.length)}</p>
        {progress && progress.all > 0 && <p className="text-sm text-soft tabular-nums">{m.count(Math.min(progress.done, progress.all), progress.all)}</p>}
      </div>
      <h2 className="mt-1.5 flex items-center gap-2.5 text-xl font-semibold tracking-tight">
        {working && <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-glow shadow-[0_0_10px_var(--glow)]" aria-hidden="true" />}
        {title ?? m.title[current]}
      </h2>
      <div className="mt-1 max-w-2xl text-sm text-soft">{what ?? m.what[current]}</div>
      <ol className="mt-5 grid gap-1.5 sm:gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((step, i) => (
          <li key={step} aria-current={i === index ? "step" : undefined}>
            <span className="block h-1.5 overflow-hidden rounded-full bg-line">
              <span
                className="block h-full rounded-full bg-glow transition-[width] duration-500"
                style={{ width: i < index ? "100%" : i === index ? `${Math.round(share * 100)}%` : "0%" }}
              />
            </span>
            <span className={`mt-2 hidden text-xs sm:block ${i === index ? "font-semibold text-ink" : i < index ? "text-soft" : "text-faint"}`}>
              {i < index && <span aria-hidden="true">✓ </span>}
              {m.name[step]}
            </span>
          </li>
        ))}
      </ol>
      {children && <div className="mt-5 border-t border-line pt-4 text-sm">{children}</div>}
    </section>
  );
}
