"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { markHoliday, setHolidaySets, skipHoliday } from "@/app/holiday-actions";
import type { Lang } from "@/lib/dates";
import type { HolidaySuggestion } from "@/lib/holiday-data";
import { HOLIDAY_SETS, type HolidaySet } from "@/lib/holidays";
import { MESSAGES } from "@/lib/i18n/messages";

/**
 * "Holidays and your own days" on "To review" and /help/days: the photos of each holiday (as the
 * family keeps them) and of each of its own days, with a name to keep or change, or "not this".
 * Kept, they are one group with that name on the timeline (lib/events.ts). Admins choose which
 * holidays the family keeps, right here. On "To review" (`pick`), each card counts and shows only
 * the photos marked ✓, and opens all its photos, each with the same ✓ / ✗ as the list below.
 */
export type HolidayPick = {
  /** A waiting photo's small picture, and whether it is a video; null when it isn't in the list. */
  photo: (id: string) => { thumb: string; video: boolean } | null;
  isIn: (id: string) => boolean;
  isOut: (id: string) => boolean;
  choose: (ids: string[], keep: boolean) => void;
  /** Opens these photos large, at this one (components/import/ReviewViewer.tsx). */
  open: (ids: string[], index: number) => void;
  /** The large view is open over the window: Escape is for it. */
  viewing: boolean;
};

export function HolidaysSection({
  lang,
  items,
  sets,
  canChoose,
  title,
  pick,
}: {
  lang: Lang;
  items: HolidaySuggestion[];
  sets: HolidaySet[];
  canChoose: boolean;
  title?: string;
  pick?: HolidayPick;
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
            <HolidayCard key={item.key} lang={lang} item={item} pick={pick} />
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

function HolidayCard({ lang, item, pick }: { lang: Lang; item: HolidaySuggestion; pick?: HolidayPick }) {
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
  const [looking, setLooking] = useState(false);
  if (gone) return null;

  // On "To review": only what is marked ✓ counts and shows; all of them open in the window.
  const all = pick ? item.ids.filter((id) => pick.photo(id) !== null) : [];
  const going = pick ? all.filter((id) => pick.isIn(id)) : [];
  const out = pick ? all.filter((id) => pick.isOut(id)).length : 0;
  const thumbs = pick ? going.slice(0, 6).flatMap((id) => pick.photo(id)?.thumb ?? []) : item.thumbs;
  const kept = item.saved !== null && !editing;
  return (
    <article className={`min-w-0 rounded-[20px] p-4 ring-1 ${kept ? "bg-glow-soft/40 ring-glow/30" : "bg-paper ring-line"}`}>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <span className="rounded-full bg-glow-soft px-2.5 py-0.5 font-medium text-ink">{m.tags[item.set]}</span>
        <span className="text-soft tabular-nums">
          {item.range} · {m.count(pick ? going.length : item.count)}
          {out > 0 && ` · ${m.outCount(out)}`}
        </span>
        {pick && all.length > 0 && (
          <button type="button" onClick={() => setLooking(true)} className="ms-auto text-sm font-medium underline decoration-glow decoration-2 underline-offset-4">
            {m.seeAll(all.length)}
          </button>
        )}
      </p>
      {pick && all.length > 0 ? (
        <button type="button" onClick={() => setLooking(true)} aria-label={m.seeAll(all.length)} className="mt-3 flex min-h-14 w-full gap-1.5 overflow-hidden rounded-lg">
          {thumbs.map((src) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={src} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-lg object-cover" />
          ))}
        </button>
      ) : (
        <div className="mt-3 flex gap-1.5 overflow-hidden" aria-hidden="true">
          {thumbs.map((src) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={src} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-lg object-cover" />
          ))}
        </div>
      )}
      {pick && looking && <HolidayPhotos lang={lang} title={item.saved ?? name} range={item.range} ids={all} pick={pick} onClose={() => setLooking(false)} />}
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

/**
 * All the waiting photos of one holiday, each with ✓ / ✗ (the same as in the list below), so what
 * doesn't belong (a screenshot, a map) stays out of the group. A tap on a photo opens it large.
 * A bottom sheet on a phone, a window on a computer.
 */
function HolidayPhotos({ lang, title, range, ids, pick, onClose }: { lang: Lang; title: string; range: string; ids: string[]; pick: HolidayPick; onClose: () => void }) {
  const t = MESSAGES[lang];
  const m = t.holidays;
  const r = t.import;
  const panel = useRef<HTMLDivElement>(null);
  // Read by the key handler, which is set up once: whether a photo is open large, and how to close.
  const latest = useRef({ viewing: pick.viewing, onClose });
  useEffect(() => {
    latest.current = { viewing: pick.viewing, onClose };
  });

  // The page behind holds still while the window is open; Escape closes it (unless a photo is open large).
  useEffect(() => {
    const root = document.documentElement;
    const was = root.style.overflow;
    root.style.overflow = "hidden";
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !latest.current.viewing) latest.current.onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = was;
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const going = ids.filter((id) => pick.isIn(id)).length;
  const out = ids.filter((id) => pick.isOut(id)).length;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6" role="presentation">
      <button type="button" aria-label={t.common.close} onClick={onClose} className="sheet-fade absolute inset-0 bg-black/40" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="sheet-up relative flex max-h-[88dvh] w-full max-w-3xl flex-col rounded-t-[24px] bg-card shadow-2xl outline-none md:rounded-[24px]"
      >
        <div className="border-b border-line px-5 pt-3 pb-4">
          <div aria-hidden="true" className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line md:hidden" />
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-xl font-semibold tracking-tight">
                <bdi>{title}</bdi>
              </h2>
              <p className="mt-0.5 text-sm text-soft tabular-nums">
                {range} · {m.count(going)}
                {out > 0 && ` · ${m.outCount(out)}`}
              </p>
            </div>
            <button type="button" onClick={onClose} className="shrink-0 rounded-full bg-raised px-4 py-2 text-sm font-medium hover:bg-line">
              {t.common.close}
            </button>
          </div>
          <p className="mt-2 max-w-xl text-sm text-soft">{m.sheetHelp}</p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => pick.choose(ids, true)} className="rounded-full px-3 py-1.5 text-sm font-medium ring-1 ring-line hover:ring-ink/30">
              {m.allIn}
            </button>
            <button type="button" onClick={() => pick.choose(ids, false)} className="rounded-full px-3 py-1.5 text-sm font-medium ring-1 ring-line hover:ring-ink/30">
              {m.allOut}
            </button>
          </div>
        </div>
        <ul className="grid min-h-0 grid-cols-3 gap-2.5 overflow-y-auto p-4 pb-[calc(env(safe-area-inset-bottom,0px)+16px)] sm:grid-cols-4 md:grid-cols-5">
          {ids.map((id, index) => {
            const photo = pick.photo(id);
            if (!photo) return null;
            const on = pick.isIn(id);
            const off = pick.isOut(id);
            return (
              <li key={id}>
                <button type="button" onClick={() => pick.open(ids, index)} aria-label={r.viewLarge} className="relative block aspect-square w-full overflow-hidden rounded-xl ring-1 ring-line">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo.thumb} alt="" loading="lazy" className={`h-full w-full object-cover transition-opacity ${off ? "opacity-35" : ""}`} />
                  {photo.video && <span className="absolute bottom-1 start-1 rounded bg-black/55 px-1 text-[10px] font-semibold text-white">▶</span>}
                </button>
                <div className="mt-1.5 grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => pick.choose([id], false)}
                    aria-pressed={off}
                    aria-label={r.leave}
                    className={`rounded-lg py-1.5 text-sm font-bold ${off ? "bg-red-600 text-white" : "bg-raised text-soft hover:text-ink"}`}
                  >
                    ✗
                  </button>
                  <button
                    type="button"
                    onClick={() => pick.choose([id], true)}
                    aria-pressed={on}
                    aria-label={r.keep}
                    className={`rounded-lg py-1.5 text-sm font-bold ${on ? "bg-emerald-600 text-white" : "bg-raised text-soft hover:text-ink"}`}
                  >
                    ✓
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
