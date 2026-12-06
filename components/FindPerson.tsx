"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { markInPhotos } from "@/app/find-actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import type { Candidate } from "@/lib/find-person";
import { CheckIcon } from "./Icons";

/**
 * "Photos of Bello?": a batch of photos whose words fit, to tap the ones with them; saving adds
 * them to those and remembers the rest as without them, then the next batch comes. The words
 * looked for can be changed.
 */
export function FindPerson({
  lang,
  personId,
  name,
  words,
  typed,
  items,
  total,
  byDays = false,
}: {
  lang: Lang;
  personId: string;
  name: string;
  words: string[];
  typed: string;
  items: Candidate[];
  total: number;
  /** From the days they are already in (lib/find-person.ts: sameDayCandidates): no words to search by. */
  byDays?: boolean;
}) {
  const t = MESSAGES[lang];
  const f = t.find;
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState(typed);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toggle = (id: string) => setPicked((now) => (now.has(id) ? new Set([...now].filter((other) => other !== id)) : new Set([...now, id])));
  const day = (iso: string | null) => (iso ? new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`)) : "");

  return (
    <div className="mt-6">
      {!byDays && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const value = query.trim();
            router.push(value ? `/people/${personId}/find?by=words&q=${encodeURIComponent(value)}` : `/people/${personId}/find?by=words`);
          }}
        >
          <label className="min-w-0 flex-1 text-sm">
            <span className="mb-1 block text-xs font-medium text-soft">
              {f.looking}: <bdi>{words.join(" · ")}</bdi>
            </span>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={f.wordsHelp} className="field w-full" />
          </label>
          <button type="submit" className="rounded-full bg-card px-5 py-2.5 text-sm font-medium ring-1 ring-line hover:ring-ink/30">
            {f.search}
          </button>
        </form>
      )}

      {note && (
        <p role="status" className="mt-4 rounded-[14px] bg-glow-soft px-4 py-3 text-sm font-medium">
          {note}
        </p>
      )}

      {items.length === 0 ? (
        <p className="mt-8 text-soft">{byDays ? f.emptyDays(name) : f.empty(name)}</p>
      ) : (
        <>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="text-soft">{f.more(total)}</span>
            <span className="flex gap-3">
              <button type="button" onClick={() => setPicked(new Set(items.map((item) => item.id)))} className="font-medium text-soft hover:text-ink">
                {f.all}
              </button>
              <button type="button" onClick={() => setPicked(new Set())} className="font-medium text-soft hover:text-ink">
                {f.none}
              </button>
            </span>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
            {items.map((item) => {
              const on = picked.has(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(item.id)}
                  className={`relative aspect-square overflow-hidden rounded-[12px] ring-2 transition ${on ? "ring-ink" : "ring-transparent"}`}
                  title={day(item.day)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.thumb} alt={day(item.day)} loading="lazy" className={`h-full w-full object-cover transition ${on ? "" : "opacity-80"}`} />
                  {item.video && <span className="absolute bottom-1 start-1 rounded bg-black/60 px-1 text-[10px] text-white">▶</span>}
                  <span className={`absolute top-1.5 end-1.5 grid h-6 w-6 place-items-center rounded-full ring-1 ${on ? "bg-ink text-paper ring-ink" : "bg-card/80 text-transparent ring-line"}`}>
                    <CheckIcon size={14} />
                  </span>
                </button>
              );
            })}
          </div>
          <div className="sticky bottom-24 z-10 mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-card/95 p-3 shadow-[var(--shadow)] ring-1 ring-line backdrop-blur md:bottom-4">
            <span className="text-sm font-medium">{f.picked(picked.size, items.length)}</span>
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const tapped = items.filter((item) => picked.has(item.id)).map((item) => item.id);
                  const left = items.filter((item) => !picked.has(item.id)).map((item) => item.id);
                  const result = await markInPhotos(personId, tapped, left);
                  if (result.ok) {
                    setNote(f.saved(result.added, name));
                    setPicked(new Set());
                    router.refresh();
                  }
                })
              }
              className="btn-primary rounded-full px-6 py-3 font-medium disabled:opacity-50"
            >
              {f.save(items.length)}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
