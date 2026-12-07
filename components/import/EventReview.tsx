"use client";

import { GoesTo } from "./GoesTo";
import { useState } from "react";
import { useBusy } from "./use-busy";
import { applyEvents, askFamily, dismissEvents } from "@/app/connect-actions";
import { formatDayRange, type Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { CheckIcon } from "../Icons";
import { Near } from "@/components/Near";
import { useReviewTranslation, Wants } from "./ReviewTranslation";
import { PanelMedia, SidePanel } from "./SidePanel";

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
  /** `large`: each photo large, its video, its Live Photo seconds (addresses), for the side panel. */
  photos: { count: number; thumbs: string[]; ids: string[]; large: { full: string | null; video: string | null; clip: string | null }[]; authors: { name: string; n: number }[] };
};

/**
 * Events a chat tells about, each with everyone's photos from those days and who added them:
 * name those days (they become one named group on the timeline), ask the family about them
 * (/help/days), or drop the suggestion. While the selection is on, the family can't open /help/days,
 * so asking is offered only when `canAsk` (one already asked can still be taken back).
 */
export function EventReview({ lang, items: initial, goes, canAsk = true }: { lang: Lang; items: EventItem[]; goes?: string; canAsk?: boolean }) {
  const tr = useReviewTranslation();
  // The AI's name as it came: only that is translated (a name being changed here isn't saved yet).
  const [named] = useState(() => new Map(initial.map((item) => [item.id, item.name])));
  const t = MESSAGES[lang];
  const c = t.connect;
  const [items, setItems] = useState(initial);
  const { busy, run } = useBusy();
  // An event's photo shown large in the side panel, beside the list (components/import/SidePanel.tsx).
  const [open, setOpen] = useState<{ id: string; index: number } | null>(null);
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
      {goes && <GoesTo text={goes} />}
      {/* Drawn as they come near the screen (components/Near.tsx); a line between them, not above the first. */}
      <ul className="mt-5 [&>:first-child>:first-child]:border-t-0">
        <Near
          items={items}
          keyOf={(item) => item.id}
          first={6}
          ghost={() => <li aria-hidden="true" className="h-[259px] border-t border-line sm:h-[215px]" />}
          render={(item) => (
          <li key={item.id} className="border-t border-line py-4">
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
            <Wants refs={[{ kind: "event.name", id: item.id, text: named.get(item.id) === item.name ? item.name : null }, { kind: "event.why", id: item.id, text: item.why }]} />
            {named.get(item.id) === item.name && tr.shown("event.name", item.id, item.name) && (
              <p dir="auto" className="mt-1 text-sm text-soft">
                {tr.text("event.name", item.id, item.name)}
              </p>
            )}
            {item.why && (
              <p dir="auto" className="mt-1.5 text-sm text-soft italic">
                {tr.text("event.why", item.id, item.why)}
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {item.photos.thumbs.map((thumb, i) => (
                // Opens the photo large in the side panel, on this page, so the place in this long list is kept.
                <button
                  key={thumb}
                  type="button"
                  onClick={() => setOpen({ id: item.id, index: i })}
                  aria-label={t.import.viewLarge}
                  className={`relative block cursor-zoom-in rounded-[10px] transition hover:ring-2 hover:ring-ink/40 focus-visible:ring-2 focus-visible:ring-glow ${open?.id === item.id && open.index === i ? "ring-2 ring-ink" : ""}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumb} alt="" className="h-14 w-14 rounded-[10px] object-cover" />
                  {item.photos.large[i]?.video && <span className="absolute bottom-0.5 start-0.5 rounded-full bg-black/55 px-1 text-[9px] font-semibold text-white">▶</span>}
                </button>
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
              {(canAsk || item.asked) && (
                <button
                  type="button"
                  onClick={() => act(item.id, item.asked ? "unask" : "ask")}
                  disabled={busy.has(item.id)}
                  className={`rounded-full px-4 py-2 text-sm font-medium ring-1 disabled:opacity-50 ${item.asked ? "bg-glow-soft ring-glow/40" : "bg-card ring-line hover:ring-ink/30"}`}
                >
                  {item.asked ? `${c.asked} · ${c.unask}` : c.ask}
                </button>
              )}
              <button type="button" onClick={() => act(item.id, "drop")} disabled={busy.has(item.id)} className="rounded-full bg-raised px-4 py-2 text-sm font-medium text-soft hover:text-ink disabled:opacity-50">
                {c.dismiss}
              </button>
            </div>
          </li>
          )}
        />
      </ul>
      {(() => {
        const event = open ? items.find((item) => item.id === open.id) : null;
        if (!open || !event) return null;
        const large = event.photos.large[open.index] ?? { full: event.photos.thumbs[open.index] ?? null, video: null, clip: null };
        const go = (index: number) => setOpen({ id: event.id, index });
        return (
          <SidePanel
            label={event.name}
            counter={t.links.of(open.index + 1, event.photos.thumbs.length)}
            onClose={() => setOpen(null)}
            onPrev={open.index > 0 ? () => go(open.index - 1) : null}
            onNext={open.index < event.photos.thumbs.length - 1 ? () => go(open.index + 1) : null}
            labels={{ close: t.common.close, previous: t.links.previous, next: t.links.next }}
          >
            <PanelMedia full={large.full} video={large.video} clip={large.clip} liveLabel={t.memory.playLive} />
            <div className="space-y-2 p-4 sm:p-5">
              <p className="text-xs text-soft">
                {c.kinds[event.kind] ?? c.kinds.other} · {formatDayRange(event.fromDay, event.toDay, lang)}
                {event.place ? ` · ${event.place}` : ""}
              </p>
              <p dir="auto" className="text-lg font-semibold">
                {event.name}
              </p>
              {event.why && (
                <p dir="auto" className="text-sm text-soft italic">
                  {tr.text("event.why", event.id, event.why)}
                </p>
              )}
            </div>
          </SidePanel>
        );
      })()}
    </section>
  );
}
