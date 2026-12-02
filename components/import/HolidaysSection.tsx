"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { markHoliday, setHolidaySets, skipHoliday } from "@/app/holiday-actions";
import type { Lang } from "@/lib/dates";
import type { HolidaySuggestion } from "@/lib/holiday-data";
import { HOLIDAY_SETS, type HolidaySet } from "@/lib/holidays";
import { MESSAGES } from "@/lib/i18n/messages";

/**
 * "Holidays and your own days" on "To review" and /help/days: the photos of each holiday (as the
 * family keeps them) and of each of its own days, with a name to keep or change, or "not this".
 * Kept, they are one group with that name on the timeline (lib/events.ts). Admins choose which
 * holidays the family keeps, right here.
 */
export function HolidaysSection({
  lang,
  items,
  sets,
  canChoose,
  title,
}: {
  lang: Lang;
  items: HolidaySuggestion[];
  sets: HolidaySet[];
  canChoose: boolean;
  title?: string;
}) {
  const m = MESSAGES[lang].holidays;
  return (
    <section className="rounded-[24px] bg-card p-4 ring-1 ring-line md:p-5">
      <h2 className="text-lg font-semibold tracking-tight">
        {title ?? m.title} {items.length > 0 && <span className="text-sm font-normal text-soft tabular-nums">{items.length}</span>}
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-soft">{m.help}</p>
      <SetChoice lang={lang} sets={sets} canChoose={canChoose} />
      {items.length > 0 && (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {items.map((item) => (
            <HolidayCard key={item.key} lang={lang} item={item} />
          ))}
        </div>
      )}
    </section>
  );
}

/** Which holidays the family keeps: chips admins can switch on and off; others see them. */
function SetChoice({ lang, sets, canChoose }: { lang: Lang; sets: HolidaySet[]; canChoose: boolean }) {
  const m = MESSAGES[lang].holidays;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [on, setOn] = useState<HolidaySet[]>(sets);
  const toggle = (set: HolidaySet) => {
    const next = on.includes(set) ? on.filter((other) => other !== set) : [...on, set];
    setOn(next);
    start(async () => {
      await setHolidaySets(next);
      router.refresh();
    });
  };
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
      <span className="text-soft">{m.setsTitle}:</span>
      {HOLIDAY_SETS.map((set) =>
        canChoose ? (
          <button
            key={set}
            type="button"
            aria-pressed={on.includes(set)}
            disabled={pending}
            onClick={() => toggle(set)}
            className={`rounded-full px-3 py-1 font-medium ring-1 transition ${on.includes(set) ? "bg-ink text-paper ring-ink" : "bg-card text-soft ring-line hover:text-ink"}`}
          >
            {on.includes(set) && <span aria-hidden="true">✓ </span>}
            {m.sets[set]}
          </button>
        ) : on.includes(set) ? (
          <span key={set} className="rounded-full bg-raised px-3 py-1 font-medium">
            {m.sets[set]}
          </span>
        ) : null,
      )}
    </div>
  );
}

function HolidayCard({ lang, item }: { lang: Lang; item: HolidaySuggestion }) {
  const t = MESSAGES[lang];
  const m = t.holidays;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState(item.saved ?? item.suggested);
  const [editing, setEditing] = useState(false);
  const [gone, setGone] = useState(false);
  const save = (title: string) =>
    start(async () => {
      await markHoliday(item.first, item.until, title);
      setEditing(false);
      router.refresh();
    });
  const skip = () =>
    start(async () => {
      if ((await skipHoliday(item.key, true)).ok) setGone(true);
      router.refresh();
    });
  if (gone) return null;

  const kept = item.saved !== null && !editing;
  return (
    <article className={`rounded-[20px] p-4 ring-1 ${kept ? "bg-glow-soft/40 ring-glow/30" : "bg-paper ring-line"}`}>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <span className="rounded-full bg-glow-soft px-2.5 py-0.5 font-medium text-ink">{m.tags[item.set]}</span>
        <span className="text-soft tabular-nums">
          {item.range} · {m.count(item.count)}
        </span>
      </p>
      <div className="mt-3 flex gap-1.5 overflow-hidden" aria-hidden="true">
        {item.thumbs.map((src) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={src} src={src} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-lg object-cover" />
        ))}
      </div>
      {kept ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <p className="font-semibold">
              <span aria-hidden="true">✓ </span>
              <bdi>{item.saved}</bdi>
            </p>
            <p className="text-xs text-soft">{m.kept}</p>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <button type="button" onClick={() => setEditing(true)} className="text-soft hover:text-ink">
              {m.edit}
            </button>
            <button type="button" disabled={pending} onClick={() => save("")} className="text-soft hover:text-ink">
              {m.undo}
            </button>
          </div>
        </div>
      ) : (
        <form
          className="mt-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) save(name);
          }}
        >
          <label className="text-xs font-medium text-soft" htmlFor={`holiday-${item.key}`}>
            {m.name}
          </label>
          <input
            id={`holiday-${item.key}`}
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
            className="mt-1 w-full rounded-xl bg-card px-3 py-2 ring-1 ring-line outline-none focus:ring-2 focus:ring-glow"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="submit" disabled={pending || !name.trim()} className="btn-primary rounded-full px-4 py-2 text-sm font-medium disabled:opacity-40">
              {m.keep}
            </button>
            {item.saved === null && (
              <button type="button" disabled={pending} onClick={skip} className="rounded-full px-4 py-2 text-sm text-soft ring-1 ring-line hover:text-ink">
                {m.notThis}
              </button>
            )}
          </div>
        </form>
      )}
    </article>
  );
}
