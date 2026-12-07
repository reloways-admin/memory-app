"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveYear, sendYears } from "@/app/year-actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { YearSheet } from "./YearSheet";

export type YearItem = {
  memoryId: string;
  src: string | null;
  width: number | null;
  height: number | null;
  shownYear: number | null;
  shownFromAi: boolean;
  answer: "same" | "changed" | "unknown" | null;
  year: number | null;
};

type Kept = { answer: YearItem["answer"]; year: number | null };

/**
 * The person asked goes through every photo in one list (lib/years.ts), each with its year: change it,
 * say "don't know", or take that back. Each choice is kept at once (they may close the page and come
 * back), but nothing is sent before the one button at the end.
 */
export function YearList({ lang, askId, askedByName, items, fromDecade }: { lang: Lang; askId: string; askedByName: string | null; items: YearItem[]; fromDecade: number }) {
  const y = MESSAGES[lang].years;
  const router = useRouter();
  const [kept, setKept] = useState<Record<string, Kept>>(() => Object.fromEntries(items.map((item) => [item.memoryId, { answer: item.answer, year: item.year }])));
  const [open, setOpen] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [sending, startSending] = useTransition();

  const settle = (item: YearItem) => {
    const now = kept[item.memoryId];
    const answer = now.answer ?? (item.shownYear !== null ? "same" : "unknown");
    return { answer, year: answer === "changed" ? now.year : answer === "same" ? item.shownYear : null };
  };
  const counts = items.reduce(
    (sum, item) => {
      const { answer } = settle(item);
      sum[answer]++;
      return sum;
    },
    { same: 0, changed: 0, unknown: 0 },
  );

  const keep = (item: YearItem, answer: Kept["answer"], year: number | null) => {
    setKept((all) => ({ ...all, [item.memoryId]: { answer, year } }));
    setFailed(false);
    saveYear({ askId, memoryId: item.memoryId, answer, year }).then(
      (result) => !result.ok && setFailed(true),
      () => setFailed(true),
    );
  };

  const send = () =>
    startSending(async () => {
      const result = await sendYears(askId).catch(() => ({ ok: false as const }));
      if (!result.ok) return setFailed(true);
      router.refresh();
    });

  const chosen = open ? items.find((item) => item.memoryId === open) : null;
  const button = "rounded-full px-4 py-2 text-sm font-medium";

  return (
    <>
      <p className="mt-4 text-sm font-medium text-faint tabular-nums">{y.counts(items.length, counts.changed, counts.unknown)}</p>
      <ol className="mt-4 flex flex-col gap-4">
        {items.map((item, index) => {
          const now = kept[item.memoryId];
          const { answer, year } = settle(item);
          const changed = answer === "changed";
          const unknown = answer === "unknown";
          const note = changed
            ? item.shownYear !== null
              ? y.changedFrom(item.shownYear)
              : y.changedNew
            : unknown
              ? now.answer === "unknown"
                ? y.unknownNote
                : y.noYear
              : item.shownFromAi
                ? y.shownAi
                : y.shownNow;
          return (
            <li key={item.memoryId} className={`rounded-[22px] bg-card p-3 ${changed ? "ring-2 ring-glow" : "ring-1 ring-line"}`}>
              {item.src && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.src}
                  alt=""
                  width={item.width ?? undefined}
                  height={item.height ?? undefined}
                  loading={index < 2 ? "eager" : "lazy"}
                  className="block h-auto max-h-[70dvh] w-full rounded-[14px] bg-raised object-contain"
                />
              )}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-1">
                <div className="min-w-0">
                  <p className={`font-display text-4xl font-medium tabular-nums ${changed ? "text-glow" : unknown ? "text-faint" : "text-ink"}`}>{year ?? "?"}</p>
                  <p className="text-sm text-soft">{note}</p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {now.answer === null && (
                    <button type="button" onClick={() => keep(item, "unknown", null)} className={`${button} text-soft hover:text-ink`}>
                      {y.dontKnow}
                    </button>
                  )}
                  {now.answer !== null && (
                    <button type="button" onClick={() => keep(item, null, null)} className={`${button} text-soft hover:text-ink`}>
                      {y.undo}
                    </button>
                  )}
                  <button type="button" onClick={() => setOpen(item.memoryId)} className={`${button} bg-card ring-1 ring-line hover:ring-ink/40`}>
                    {year === null ? y.pick : y.change}
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      <section className="mt-8 rounded-[24px] bg-glow-soft p-5 md:p-6">
        <h2 className="text-xl font-semibold">{y.endTitle}</h2>
        <p className="mt-1 text-soft">{y.endSummary(counts.same, counts.changed, counts.unknown)}</p>
        {failed && (
          <p role="alert" className="mt-3 text-sm font-medium text-red-700">
            {y.error}
          </p>
        )}
        <button type="button" onClick={send} disabled={sending} className="btn-primary mt-4 w-full rounded-full px-5 py-3.5 text-base font-medium disabled:opacity-50">
          {sending ? y.sending : askedByName ? y.send(askedByName) : y.sendPlain}
        </button>
        <p className="mt-3 text-center text-xs text-soft">{y.endNote}</p>
      </section>

      {chosen && (
        <YearSheet
          lang={lang}
          start={settle(chosen).year ?? chosen.shownYear ?? fromDecade + 25}
          now={settle(chosen).year}
          fromDecade={fromDecade}
          onClose={() => setOpen(null)}
          onUse={(year) => {
            // The year shown, chosen again, is simply "right".
            if (year === chosen.shownYear) keep(chosen, null, null);
            else keep(chosen, "changed", year);
            setOpen(null);
          }}
        />
      )}
    </>
  );
}
