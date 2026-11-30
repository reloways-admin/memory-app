"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { discardInbox, publishInbox, sortNextInbox } from "@/app/import-actions";
import { formatDate, parseDate, type Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

export type InboxItem = {
  id: string;
  thumb: string;
  date: string | null;
  approx: boolean;
  dateSource: "camera" | "name" | "chat" | "ai" | null;
  words: string;
  chatText: string | null;
  chatFrom: string | null;
  flag: "screenshot" | "document" | "blurry" | "other" | null;
};

/**
 * The bringer's own list of photos waiting to be published, grouped by day. Photos the AI marked
 * (screenshots, documents…) start unselected; the words can be changed before publishing.
 */
export function InboxReview({ lang, items, unsorted, aiOn }: { lang: Lang; items: InboxItem[]; unsorted: number; aiOn: boolean }) {
  const t = MESSAGES[lang];
  const m = t.import;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(() => new Set(items.filter((item) => !item.flag).map((item) => item.id)));
  const [words, setWords] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [sorting, setSorting] = useState(false);

  // Days, oldest first; photos without a date at the end.
  const groups = useMemo(() => {
    const byDay = new Map<string, InboxItem[]>();
    for (const item of items) {
      const key = item.date ?? "";
      byDay.set(key, [...(byDay.get(key) ?? []), item]);
    }
    return [...byDay.entries()].sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)));
  }, [items]);

  const toggle = (ids: string[], on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  const publish = () =>
    start(async () => {
      const ids = [...selected];
      const changes = Object.fromEntries(ids.filter((id) => words[id] !== undefined).map((id) => [id, { words: words[id] }]));
      let count = 0;
      for (let i = 0; i < ids.length; i += 100) {
        const result = await publishInbox(ids.slice(i, i + 100), changes);
        if (result.ok) count += result.count;
      }
      setNote(m.published(count));
      setSelected(new Set());
      router.refresh();
    });

  const discard = () =>
    start(async () => {
      const ids = [...selected];
      for (let i = 0; i < ids.length; i += 100) await discardInbox(ids.slice(i, i + 100));
      setConfirming(false);
      setSelected(new Set());
      router.refresh();
    });

  const sortRest = async () => {
    setSorting(true);
    for (;;) {
      const result = await sortNextInbox(lang).catch(() => ({ ok: false as const }));
      if (!result.ok || result.left === 0 || result.sorted === 0) break;
      router.refresh();
    }
    setSorting(false);
    router.refresh();
  };

  if (items.length === 0) {
    return (
      <div className="mt-10 rounded-[24px] bg-card p-10 text-center ring-1 ring-line">
        {note && <p className="mb-3 font-medium">{note}</p>}
        <p className="text-soft">{m.empty}</p>
        <Link href="/import" className="btn-primary mt-6 inline-block rounded-full px-6 py-3 font-medium">
          {m.title}
        </Link>
      </div>
    );
  }

  return (
    <div className="pb-24">
      {aiOn && unsorted > 0 && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[18px] bg-glow-soft px-5 py-4">
          <span className="text-sm font-medium">{m.sortingLeft(unsorted)}</span>
          <button type="button" disabled={sorting} onClick={() => void sortRest()} className="btn-primary rounded-full px-5 py-2 text-sm font-medium disabled:opacity-50">
            {sorting ? m.sorting + "…" : m.sortNow}
          </button>
        </div>
      )}
      {note && <p className="mt-6 font-medium">{note}</p>}

      <div className="mt-8 space-y-12">
        {groups.map(([day, list]) => {
          const ids = list.map((item) => item.id);
          const all = ids.every((id) => selected.has(id));
          return (
            <section key={day || "none"}>
              <div className="mb-4 flex items-baseline justify-between gap-3 border-b border-line pb-2">
                <h2 className="text-lg font-semibold tracking-tight">
                  {day ? formatDate(parseDate(day), lang) : m.noDate}
                  <span className="ms-2 text-sm font-normal text-soft">{m.found(list.length)}</span>
                </h2>
                <button type="button" onClick={() => toggle(ids, !all)} className="text-sm text-soft hover:text-ink">
                  {all ? m.none : m.all}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {list.map((item) => {
                  const on = selected.has(item.id);
                  return (
                    <article key={item.id} className={`rounded-[18px] bg-card p-2 ring-1 transition ${on ? "ring-ink/70" : "opacity-60 ring-line"}`}>
                      <button type="button" onClick={() => toggle([item.id], !on)} className="print relative block w-full" aria-pressed={on}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={item.thumb} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                        <span
                          className={`absolute end-2 top-2 flex h-6 w-6 items-center justify-center rounded-full ${on ? "bg-ink text-paper" : "bg-paper/80 ring-1 ring-line"}`}
                          aria-hidden="true"
                        >
                          {on && (
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M5 12.5l4.5 4.5L19 7.5" />
                            </svg>
                          )}
                        </span>
                        {item.flag && (
                          <span className="absolute start-2 top-2 rounded-full bg-paper/90 px-2 py-0.5 text-[11px] font-semibold">{m.flags[item.flag]}</span>
                        )}
                      </button>
                      <div className="px-1 pt-2">
                        {((item.dateSource && item.dateSource !== "camera") || item.chatFrom) && (
                          <p className="text-[11px] text-faint">
                            {[
                              item.dateSource && item.dateSource !== "camera" && item.date ? formatDate(parseDate(item.date, item.approx), lang) : null,
                              item.dateSource && item.dateSource !== "camera" ? m.dateFrom[item.dateSource] : null,
                              item.chatFrom,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                        <textarea
                          dir="auto"
                          rows={2}
                          value={words[item.id] ?? item.words}
                          onChange={(event) => setWords({ ...words, [item.id]: event.target.value })}
                          placeholder={m.wordsPlaceholder}
                          maxLength={4000}
                          className="mt-1.5 w-full resize-none rounded-lg bg-transparent px-1 py-1 text-sm outline-none placeholder:text-faint focus:bg-raised"
                        />
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* The action bar stays at the bottom of the screen. */}
      <div className="glass fixed inset-x-3 bottom-[5.5rem] z-40 rounded-[20px] border border-line/70 shadow-[var(--shadow-lift)] min-[1120px]:safe-bottom min-[1120px]:inset-x-0 min-[1120px]:bottom-0 min-[1120px]:rounded-none min-[1120px]:border-x-0 min-[1120px]:border-b-0 min-[1120px]:shadow-none">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-3 md:px-8">
          {confirming ? (
            <>
              <span className="text-sm font-medium">{m.discardConfirm(selected.size)}</span>
              <button type="button" disabled={pending} onClick={discard} className="ms-auto rounded-full bg-red-600 px-5 py-2 text-sm font-medium text-white disabled:opacity-50">
                {m.discardYes}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="rounded-full px-4 py-2 text-sm text-soft hover:text-ink">
                {m.cancel}
              </button>
            </>
          ) : (
            <>
              <span className="text-sm text-soft tabular-nums">{m.selected(selected.size)}</span>
              <button type="button" onClick={() => toggle(items.map((item) => item.id), true)} className="text-sm text-soft hover:text-ink">
                {m.all}
              </button>
              <button type="button" onClick={() => setSelected(new Set())} className="text-sm text-soft hover:text-ink">
                {m.none}
              </button>
              <button
                type="button"
                disabled={pending || selected.size === 0}
                onClick={() => setConfirming(true)}
                className="ms-auto rounded-full px-4 py-2 text-sm font-medium text-soft ring-1 ring-line hover:text-ink disabled:opacity-40"
              >
                {m.discard}
              </button>
              <button type="button" disabled={pending || selected.size === 0} onClick={publish} className="btn-primary rounded-full px-6 py-2.5 font-medium disabled:opacity-40">
                {pending ? m.publishing : m.publish(selected.size)}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
