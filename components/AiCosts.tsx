"use client";

import { useState, type CSSProperties } from "react";
import type { AiCostReport, CostLine } from "@/lib/ai-costs";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { LOCALE } from "./activity/When";

/** Dollars as on a bill: $12.34; below a cent "<$0.01"; nothing spent "$0". */
export function money(usd: number): string {
  if (usd <= 0) return "$0";
  if (usd < 0.01) return "<$0.01";
  return `$${usd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "claude-opus-5-5" → "Opus 5.5"; other models as they are named. */
export function shortModel(model: string): string {
  const claude = /^claude-([a-z]+)-(\d+)-(\d+)/.exec(model);
  if (claude) return `${claude[1][0].toUpperCase()}${claude[1].slice(1)} ${claude[2]}.${claude[3]}`;
  if (/transcribe|whisper/.test(model)) return "OpenAI";
  return model;
}

/** A round top for the scale: 1, 2 or 5 times a power of ten, at least the highest day. */
function niceTop(max: number): number {
  if (max <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 5, 10].map((step) => step * power).find((top) => top >= max) ?? 10 * power;
}

/** The day's box above its column; at the two ends it leans inward, so it is never cut off. */
function tipPlace(index: number, days: number): CSSProperties {
  const at = ((index + 0.5) / days) * 100;
  const shift = at > 70 ? "-100%" : at < 30 ? "0%" : "-50%";
  return { left: `${at}%`, transform: `translate(${shift}, -100%)` };
}

/**
 * What the AI cost (lib/ai-costs.ts), on the admins' "AI and storage" page: today, this month, last
 * month and since the start; each bill; a column for each of the last 30 days (tap one to see what was
 * done on it); then what each kind of work cost, most expensive first.
 */
export function AiCosts({ lang, report }: { lang: Lang; report: AiCostReport }) {
  const c = MESSAGES[lang].family.costs;
  const [chosen, setChosen] = useState<"last30" | "all" | string>("last30");
  const [hover, setHover] = useState<number | null>(null);
  const number = (n: number) => n.toLocaleString(LOCALE[lang]);
  const dayLabel = (day: string, long = false) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString(LOCALE[lang], long ? { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" } : { day: "numeric", month: "numeric", timeZone: "UTC" });

  if (report.allTime.calls === 0) return <p className="pt-2">{c.noneYet}</p>;

  const today = report.days.at(-1);
  const top = niceTop(Math.max(...report.days.map((day) => day.usd)));
  const highest = report.days.reduce((best, day, index) => (day.usd > (report.days[best]?.usd ?? 0) ? index : best), 0);
  const picked = chosen === "last30" ? report.last30 : chosen === "all" ? report.allTime : report.days.find((day) => day.day === chosen);
  const lines: CostLine[] = picked?.lines ?? [];
  const most = Math.max(...lines.map((line) => line.usd), 0);
  const shown = hover === null ? null : report.days[hover];

  const figures: [string, number][] = [
    [c.today, today?.usd ?? 0],
    [c.thisMonth, report.thisMonth],
    [c.lastMonth, report.lastMonth],
    [c.allTime, report.allTime.usd],
  ];

  const chip = (key: string, label: string) => (
    <button
      key={key}
      type="button"
      aria-pressed={chosen === key}
      onClick={() => setChosen(key)}
      className={`rounded-full px-3.5 py-1.5 text-sm font-medium ${chosen === key ? "bg-ink text-paper" : "text-soft ring-1 ring-line hover:text-ink"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="pt-4">
      <h3 className="text-base font-medium text-ink">{c.title}</h3>

      <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {figures.map(([label, usd]) => (
          <div key={label} className="rounded-[16px] bg-card px-3.5 py-3 ring-1 ring-line">
            <dt className="text-xs text-soft">{label}</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums text-ink">
              <bdi dir="ltr">{money(usd)}</bdi>
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-4">
        <p className="text-xs text-faint">{c.bills}</p>
        {(
          [
            [c.anthropic, report.byProvider.anthropic],
            [c.openai, report.byProvider.openai],
          ] as const
        ).map(([who, usd]) => (
          <p key={who} className="mt-1 flex items-baseline gap-2">
            <span className="min-w-0 flex-1">{who}</span>
            <bdi dir="ltr" className="font-medium tabular-nums text-ink">
              {money(usd)}
            </bdi>
          </p>
        ))}
      </div>

      <figure className="mt-6">
        <figcaption className="text-sm font-medium text-ink">{c.chart}</figcaption>
        <p className="text-xs text-faint">{c.tapHint}</p>
        {/* Time runs left to right in every language, like the providers' own charts. */}
        <div dir="ltr" className="relative mt-3 flex h-44 gap-2">
          <div className="flex w-10 shrink-0 flex-col justify-between pb-5 text-end text-[11px] tabular-nums text-faint" aria-hidden="true">
            <span>{money(top)}</span>
            <span>{money(top / 2)}</span>
            <span>$0</span>
          </div>
          <div className="relative flex-1">
            <div className="pointer-events-none absolute inset-x-0 top-0 bottom-5 flex flex-col justify-between" aria-hidden="true">
              <div className="h-px bg-line" />
              <div className="h-px bg-line" />
              <div className="h-px bg-line" />
            </div>
            <div className="absolute inset-x-0 top-0 bottom-5 flex items-end" onMouseLeave={() => setHover(null)}>
              {report.days.map((day, index) => {
                const height = (day.usd / top) * 100;
                const dim = chosen !== "last30" && chosen !== "all" && chosen !== day.day;
                return (
                  <button
                    key={day.day}
                    type="button"
                    aria-pressed={chosen === day.day}
                    aria-label={`${dayLabel(day.day, true)}: ${money(day.usd)}, ${c.calls(number(day.calls))}`}
                    onClick={() => setChosen(chosen === day.day ? "last30" : day.day)}
                    onMouseEnter={() => setHover(index)}
                    onFocus={() => setHover(index)}
                    onBlur={() => setHover(null)}
                    className="group relative flex h-full flex-1 items-end justify-center rounded-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink"
                  >
                    {index === highest && day.usd > 0 && (
                      <span className="absolute z-10 whitespace-nowrap text-[11px] font-semibold tabular-nums text-ink" style={{ bottom: `calc(${height}% + 4px)` }}>
                        {money(day.usd)}
                      </span>
                    )}
                    <span
                      className={`block w-[70%] max-w-[14px] rounded-t-[4px] bg-glow transition-opacity ${dim ? "opacity-35" : ""} ${hover === index ? "opacity-80" : ""}`}
                      style={{ height: day.usd > 0 ? `max(${height}%, 2px)` : "1px", opacity: day.usd > 0 ? undefined : 0.4 }}
                    />
                  </button>
                );
              })}
            </div>
            <div className="absolute inset-x-0 bottom-0 flex justify-between text-[11px] tabular-nums text-faint" aria-hidden="true">
              <span>{dayLabel(report.days[0].day)}</span>
              <span>{dayLabel(report.days[Math.floor(report.days.length / 2)].day)}</span>
              <span>{dayLabel(report.today)}</span>
            </div>
            {shown && hover !== null && (
              <div
                role="status"
                dir={lang === "he" ? "rtl" : "ltr"}
                className="pointer-events-none absolute -top-2 z-20 whitespace-nowrap rounded-xl bg-ink px-3 py-1.5 text-xs text-paper shadow-[var(--shadow-lift)]"
                style={tipPlace(hover, report.days.length)}
              >
                <strong className="tabular-nums">
                  <bdi dir="ltr">{money(shown.usd)}</bdi>
                </strong>
                <span className="opacity-75">
                  {" · "}
                  {dayLabel(shown.day, true)}
                  {" · "}
                  {c.calls(number(shown.calls))}
                </span>
              </div>
            )}
          </div>
        </div>
      </figure>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {chip("last30", c.last30)}
        {chip("all", c.all)}
        {chosen !== "last30" && chosen !== "all" && chip(chosen, dayLabel(chosen, true))}
      </div>

      {lines.length === 0 ? (
        <p className="mt-3">{c.none}</p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {lines.map((line) => (
            <li key={`${line.kind}:${line.model}`}>
              <div className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate text-ink">
                  {c.kinds[line.kind] ?? line.kind}
                  <span className="text-xs text-faint"> · {shortModel(line.model)}</span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-faint">{c.calls(number(line.calls))}</span>
                {line.usd === 0 && line.kind === "transcribe" ? (
                  <span className="shrink-0 text-end text-xs text-faint">{c.unpriced}</span>
                ) : (
                  <bdi dir="ltr" className="w-20 shrink-0 text-end font-medium tabular-nums text-ink">
                    {money(line.usd)}
                  </bdi>
                )}
              </div>
              <div className="mt-1 h-1 rounded-full bg-line/60" aria-hidden="true">
                <div className="h-1 rounded-full bg-glow" style={{ width: `${most > 0 ? Math.max(1, (line.usd / most) * 100) : 0}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}

      {report.oldTranscripts && (
        <p className="mt-4 text-xs text-faint">
          {report.oldTranscripts.minutes >= 1
            ? c.oldTranscripts(number(report.oldTranscripts.calls), number(Math.round(report.oldTranscripts.minutes)), money(report.oldTranscripts.usd))
            : c.oldTranscriptsBare(number(report.oldTranscripts.calls))}
        </p>
      )}

      <details className="mt-4">
        <summary className="cursor-pointer text-sm text-soft hover:text-ink">{c.table}</summary>
        <table className="mt-2 w-full text-sm">
          <thead>
            <tr className="text-xs text-faint">
              <th className="py-1 text-start font-medium">{c.day}</th>
              <th className="py-1 text-end font-medium">{c.callsHead}</th>
              <th className="py-1 text-end font-medium">{c.cost}</th>
            </tr>
          </thead>
          <tbody>
            {[...report.days].reverse().map((day) => (
              <tr key={day.day} className="border-t border-line/60">
                <td className="py-1">{dayLabel(day.day, true)}</td>
                <td className="py-1 text-end tabular-nums">{number(day.calls)}</td>
                <td className="py-1 text-end tabular-nums">
                  <bdi dir="ltr">{money(day.usd)}</bdi>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>

      <p className="mt-4 text-xs text-faint">{c.note}</p>
    </div>
  );
}
