"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addYearlyDay, answerYearlyDay, removeYearlyDay } from "@/app/holiday-actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

type Day = { id: string; title: string; month: number; day: number; kind: string; why?: string | null };

/**
 * "Your own days" on /help/days: the family's days that come back every year (a birthday, the day
 * two people met), to add or remove; and those a chat showed, each asked about: "Is 7 May
 * Ruth's birthday?" (yes keeps it, with its title as the member leaves it; no drops it).
 */
export function YearlyDays({ lang, kept, suggested, bornNote }: { lang: Lang; kept: Day[]; suggested: Day[]; bornNote: string | null }) {
  const m = MESSAGES[lang].holidays;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [kind, setKind] = useState<"birthday" | "anniversary" | "other">("birthday");
  const when = (day: Day) => new Intl.DateTimeFormat(lang, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2000, day.month - 1, day.day, 12)));
  const run = (work: () => Promise<unknown>) =>
    start(async () => {
      await work();
      router.refresh();
    });

  return (
    <section className="rounded-[24px] bg-card p-5 ring-1 ring-line sm:p-6">
      <h2 className="text-xl font-semibold">{m.ownTitle}</h2>
      <p className="mt-1 max-w-2xl text-sm text-soft">{m.ownHelp}</p>

      {suggested.length > 0 && (
        <div className="mt-5">
          <h3 className="font-semibold">{m.suggestedTitle}</h3>
          <ul className="mt-2 space-y-2.5">
            {suggested.map((day) => (
              <Suggested key={day.id} lang={lang} day={day} when={when(day)} pending={pending} onAnswer={(keep, name) => run(() => answerYearlyDay(day.id, keep, name))} />
            ))}
          </ul>
        </div>
      )}

      <ul className="mt-5 divide-y divide-line">
        {bornNote && <li className="py-2.5 text-sm text-soft">{bornNote}</li>}
        {kept.length === 0 && !bornNote && <li className="py-2.5 text-sm text-soft">{m.ownEmpty}</li>}
        {kept.map((day) => (
          <li key={day.id} className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0">
              <bdi className="font-medium">{day.title}</bdi>
              <span className="text-sm text-soft"> · {when(day)} · {m.kinds[day.kind] ?? m.kinds.other}</span>
            </span>
            <button type="button" disabled={pending} onClick={() => run(() => removeYearlyDay(day.id))} className="shrink-0 text-sm text-soft hover:text-ink">
              {m.remove}
            </button>
          </li>
        ))}
      </ul>

      <form
        className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          const [, month, day] = date.split("-").map(Number);
          if (!title.trim() || !month || !day) return;
          run(async () => {
            if ((await addYearlyDay({ title, month, day, kind })).ok) {
              setTitle("");
              setDate("");
            }
          });
        }}
      >
        <label className="text-sm">
          <span className="mb-1 block text-xs font-medium text-soft">{m.titleLabel}</span>
          <input dir="auto" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={60} placeholder={m.titlePlaceholder} className="field w-full" />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs font-medium text-soft">{m.dateLabel}</span>
          <input type="date" value={date} onChange={(event) => setDate(event.target.value)} className="field" />
        </label>
        <select aria-label={m.kinds.birthday} value={kind} onChange={(event) => setKind(event.target.value as typeof kind)} className="field">
          {(["birthday", "anniversary", "other"] as const).map((value) => (
            <option key={value} value={value}>
              {m.kinds[value]}
            </option>
          ))}
        </select>
        <button type="submit" disabled={pending || !title.trim() || !date} className="btn-primary rounded-full px-5 py-2.5 text-sm font-medium disabled:opacity-40">
          {m.add}
        </button>
      </form>
    </section>
  );
}

function Suggested({ lang, day, when, pending, onAnswer }: { lang: Lang; day: Day; when: string; pending: boolean; onAnswer: (keep: boolean, name: string) => void }) {
  const m = MESSAGES[lang].holidays;
  const [name, setName] = useState(day.title);
  return (
    <li className="rounded-[18px] bg-paper p-4 ring-1 ring-line">
      <p className="text-[15px]">
        <bdi>{m.suggestedLine(day.title, when)}</bdi>
      </p>
      {day.why && <p className="mt-1 text-sm text-soft italic">{day.why}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input value={name} onChange={(event) => setName(event.target.value)} maxLength={60} aria-label={m.titleLabel} className="field min-w-0 flex-1" />
        <button type="button" disabled={pending || !name.trim()} onClick={() => onAnswer(true, name)} className="btn-primary rounded-full px-4 py-2 text-sm font-medium disabled:opacity-40">
          {m.yes}
        </button>
        <button type="button" disabled={pending} onClick={() => onAnswer(false, "")} className="rounded-full px-4 py-2 text-sm text-soft ring-1 ring-line hover:text-ink">
          {m.no}
        </button>
      </div>
    </li>
  );
}
