"use client";

import { useState } from "react";
import { useBusy } from "./use-busy";
import { applyEvents, askFamily, dismissEvents } from "@/app/connect-actions";
import { formatDayRange, type Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { CheckIcon } from "../Icons";

export type EventItem = {
  id: string;
  fromDay: string;
  toDay: string;
  name: string;
  kind: string;
  why: string | null;
  place: string | null;
  asked: boolean;
  chatApp: string;
  chatName: string | null;
  photos: { count: number; thumbs: string[]; ids: string[]; authors: { name: string; n: number }[] };
};

/**
 * Events a chat tells about, each with everyone's photos from those days and who added them:
 * name those days (they become one named group on the timeline), ask the family about them
 * (/help/days), or drop the suggestion.
 */
export function EventReview({ lang, items: initial }: { lang: Lang; items: EventItem[] }) {
  const t = MESSAGES[lang];
  const c = t.connect;
  const [items, setItems] = useState(initial);
  const { busy, run } = useBusy();
  if (items.length === 0) return null;
  const app = (value: string) => (value === "whatsapp" ? "WhatsApp" : value === "telegram" ? "Telegram" : value);

  function act(id: string, what: "name" | "ask" | "unask" | "drop") {
    run([id], async () => {
      const item = items.find((other) => other.id === id);
      if (!item) return;
      if (what === "name") {
        if ((await applyEvents([id], { [id]: item.name }, true)).ok) setItems((list) => list.filter((other) => other.id !== id));
      } else if (what === "drop") {
        if ((await dismissEvents([id])).ok) setItems((list) => list.filter((other) => other.id !== id));
      } else if ((await askFamily([id], what === "ask")).ok) {
        setItems((list) => list.map((other) => (other.id === id ? { ...other, asked: what === "ask" } : other)));
      }
    });
  }

  return (
    <section aria-labelledby="event-review" className="mt-8 rounded-[24px] bg-card p-5 ring-1 ring-line sm:p-6">
      <h2 id="event-review" className="text-xl font-semibold">
        {c.reviewTitle}
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-soft">{c.reviewIntro}</p>
      <ul className="mt-5 divide-y divide-line">
        {items.map((item) => (
          <li key={item.id} className="py-4">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-soft">
              <span className="rounded-full bg-raised px-2 py-0.5 font-semibold">{c.kinds[item.kind] ?? c.kinds.other}</span>
              <span>{formatDayRange(item.fromDay, item.toDay, lang)}</span>
              {item.place && <bdi>· {item.place}</bdi>}
              <bdi>· {[app(item.chatApp), item.chatName].filter(Boolean).join(" · ")}</bdi>
            </p>
            <input
              value={item.name}
              maxLength={80}
              aria-label={c.name}
              onChange={(event) => setItems((list) => list.map((other) => (other.id === item.id ? { ...other, name: event.target.value } : other)))}
              className="field mt-2 text-lg font-semibold"
            />
            {item.why && <p className="mt-1.5 text-sm text-soft italic">{item.why}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {item.photos.thumbs.map((thumb, i) => (
                // Opens the photo itself, in a new tab, so the place in this long list is kept.
                <a key={thumb} href={`/m/${item.photos.ids[i]}`} target="_blank" rel="noopener" className="block rounded-[10px] transition hover:ring-2 hover:ring-ink/40 focus-visible:ring-2 focus-visible:ring-glow">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumb} alt="" className="h-14 w-14 rounded-[10px] object-cover" />
                </a>
              ))}
              <span className="text-sm text-soft">
                {item.photos.count ? `${c.photosFrom(item.photos.count)}: ${item.photos.authors.map((author) => `${author.name} ${author.n}`).join(" · ")}` : c.noPhotos}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => act(item.id, "name")} disabled={busy.has(item.id) || !item.name.trim()} className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink/85 disabled:opacity-50">
                <CheckIcon size={16} />
                {c.name}
              </button>
              <button
                type="button"
                onClick={() => act(item.id, item.asked ? "unask" : "ask")}
                disabled={busy.has(item.id)}
                className={`rounded-full px-4 py-2 text-sm font-medium ring-1 disabled:opacity-50 ${item.asked ? "bg-glow-soft ring-glow/40" : "bg-card ring-line hover:ring-ink/30"}`}
              >
                {item.asked ? `${c.asked} · ${c.unask}` : c.ask}
              </button>
              <button type="button" onClick={() => act(item.id, "drop")} disabled={busy.has(item.id)} className="rounded-full bg-raised px-4 py-2 text-sm font-medium text-soft hover:text-ink disabled:opacity-50">
                {c.dismiss}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
