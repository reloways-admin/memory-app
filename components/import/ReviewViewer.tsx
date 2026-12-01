"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { formatDate, parseDate, type Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { LivePhoto } from "@/components/LivePhoto";
import type { InboxItem } from "./InboxReview";
import { spotLabel } from "@/lib/geo-shape";
import { DateField, type DateState } from "@/components/DateField";
import { SpotPicker, type SpotChoice } from "@/components/SpotPicker";

/**
 * One waiting photo or video at full size, to decide quickly: ✓ keep or ✗ leave out, and on to
 * the next. A video plays; a Live Photo plays its moving seconds on a long press or from LIVE.
 * Keys: Y / N (also ט / מ on a Hebrew keyboard), the arrows, Escape. On a phone: swipe.
 * Under the photo: its date, its place and a note, and its words, to write right here.
 * Drawn straight into <body>, so it always fills the screen, whatever the page around it does.
 */
export function ReviewViewer({
  lang,
  list,
  index,
  selected,
  leftOut,
  onChoose,
  onMove,
  onClose,
  wordsOf,
  onWords,
  places,
  onPlace,
  onDate,
}: {
  lang: Lang;
  list: InboxItem[];
  index: number;
  selected: Set<string>;
  /** The ones marked ✗ (a photo neither in this nor in `selected` isn't decided yet). */
  leftOut: Set<string>;
  onChoose: (id: string, keep: boolean) => void;
  onMove: (index: number) => void;
  onClose: () => void;
  /** The words as they stand now (the person's edit, else the suggestion), and a change to them. */
  wordsOf: (item: InboxItem) => string;
  onWords: (id: string, words: string) => void;
  /** The album's places, and changing this photo's place or date (as on its card). */
  places: string[];
  onPlace: (id: string, choice: SpotChoice | null) => void;
  onDate: (id: string, input: { date: string | null; approx: boolean }) => void;
}) {
  const t = MESSAGES[lang];
  const m = t.import;
  const item = list[index];
  const rtl = lang === "he";
  const swipe = useRef<{ x: number; y: number } | null>(null);
  // Changing the date or the place here, in a small light panel under the photo.
  const [editing, setEditing] = useState<null | "date" | "place">(null);
  const [draft, setDraft] = useState<DateState>({ precision: "year", value: "", approx: false });
  const dateLabels = { exact: t.edit.exact, month: t.edit.month, year: t.edit.year, around: t.edit.around, noDate: t.edit.noDate };
  const draftReady =
    draft.precision === "none" ||
    (draft.precision === "year" && /^\d{4}$/.test(draft.value)) ||
    (draft.precision === "month" && /^\d{4}-\d{2}$/.test(draft.value)) ||
    (draft.precision === "day" && /^\d{4}-\d{2}-\d{2}$/.test(draft.value));
  const closeRef = useRef<HTMLButtonElement>(null);
  const go = (step: number) => {
    setEditing(null);
    onMove(Math.max(0, Math.min(list.length - 1, index + step)));
  };
  const decide = (keep: boolean) => {
    if (!item) return;
    onChoose(item.id, keep);
    if (index < list.length - 1) go(1);
  };

  useEffect(() => closeRef.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      const k = event.key;
      if (k === "Escape") onClose();
      else if (k === "y" || k === "Y" || k === "ט") decide(true);
      else if (k === "n" || k === "N" || k === "מ") decide(false);
      else if (k === "ArrowLeft") go(rtl ? 1 : -1);
      else if (k === "ArrowRight") go(rtl ? -1 : 1);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  if (!item || typeof document === "undefined") return null;
  const keep = selected.has(item.id);
  const out = leftOut.has(item.id);
  const date = item.date ? formatDate(parseDate(item.date, item.approx), lang) : m.noDate;
  const note = item.care ? (item.careReason ?? m.care[item.care]) : item.flag ? m.flags[item.flag] : item.reprint ? m.reprint : null;
  const similar = item.groupSize > 1 && !item.best ? m.similarTitle(item.groupSize, 0).split(" · ")[0] : null;
  // Arrows point the way they go: in Hebrew the previous one is on the right and points right.
  const chevron = (towardEnd: boolean) => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={towardEnd !== rtl ? "M9 5l7 7-7 7" : "M15 5l-7 7 7 7"} />
    </svg>
  );
  // Room left for the photo: the top row, the date and words under it, and the buttons.
  const fit = "max-h-[calc(100dvh-18rem)] max-w-[calc(100vw-1.5rem)]";

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={m.viewLarge} className="fixed inset-0 z-[60] flex h-[100dvh] flex-col bg-[#0b0b0c] text-white">
      <div className="flex items-center gap-3 px-4 pt-4">
        <button ref={closeRef} type="button" onClick={onClose} aria-label={t.common.close} className="grid h-11 w-11 place-items-center rounded-full bg-white/12 text-2xl leading-none hover:bg-white/20">
          ×
        </button>
        <span className="text-sm tabular-nums text-white/60" dir="ltr">
          {index + 1} / {list.length}
        </span>
        {item.best && <span className="rounded-full bg-[#f2c94c] px-2.5 py-0.5 text-xs font-bold text-[#1c1c1a]">⭐ {m.best}</span>}
      </div>
      <div
        className="flex min-h-0 flex-1 items-center justify-center overflow-hidden px-3 py-2"
        style={{ touchAction: "pan-y" }}
        onPointerDown={(event) => (swipe.current = { x: event.clientX, y: event.clientY })}
        onPointerUp={(event) => {
          const start = swipe.current;
          swipe.current = null;
          if (!start) return;
          const dx = event.clientX - start.x;
          if (Math.abs(dx) > 60 && Math.abs(event.clientY - start.y) < 80) go(dx < 0 !== rtl ? 1 : -1);
        }}
      >
        {/* Tight around the picture, so LIVE sits on its corner. */}
        <div className="relative inline-flex">
          {item.videoUrl ? (
            <video key={item.id} src={item.videoUrl} poster={item.full} controls autoPlay playsInline className={`${fit} rounded-[14px] bg-black object-contain`} />
          ) : (
            <LivePhoto
              key={item.id}
              src={item.full}
              clip={item.clipUrl}
              alt=""
              label={t.memory.playLive}
              className={`${fit} rounded-[14px] object-contain`}
              badgeClassName="start-3 top-3"
            />
          )}
        </div>
      </div>
      <div className="mx-auto w-full max-w-2xl px-4">
        <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-sm text-white/75">
          <button
            type="button"
            onClick={() => {
              const value = item.date ?? "";
              setDraft({ precision: value.length === 10 ? "day" : value.length === 7 ? "month" : value.length === 4 ? "year" : "none", value, approx: item.approx });
              setEditing(editing === "date" ? null : "date");
            }}
            title={m.changeDate}
            className="rounded-full px-2 py-0.5 underline decoration-white/30 underline-offset-2 hover:bg-white/10 hover:text-white"
          >
            {date} ✎
          </button>
          <button
            type="button"
            onClick={() => setEditing(editing === "place" ? null : "place")}
            title={m.changePlace}
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 underline decoration-white/30 underline-offset-2 hover:bg-white/10 hover:text-white"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
              <circle cx="12" cy="10" r="2.3" />
            </svg>
            <bdi>{item.place ?? m.noPlace}</bdi>
            {item.place && (item.placeBasis === "seen" || item.placeBasis === "nearby") ? <span className="text-white/50">· {m.placeBy[item.placeBasis]}</span> : null}
            <span aria-hidden="true">✎</span>
          </button>
          {item.spot && (
            <a href={item.spot.url} target="_blank" rel="noopener noreferrer" title={m.openSpot} className="max-w-full truncate text-white/70 underline decoration-white/30 underline-offset-2 hover:text-white">
              <bdi>{spotLabel(item.spot)}</bdi> ↗
            </a>
          )}
          {note && <span className="text-[#f2c94c]">{note}</span>}
          {similar && <span className="text-white/50">{similar}</span>}
        </p>
        {editing && (
          <div className="mx-auto mt-2 w-full max-w-md rounded-2xl bg-paper p-3 text-ink shadow-[var(--shadow-lift)]">
            {editing === "date" ? (
              <div className="space-y-2">
                <DateField state={draft} onChange={setDraft} labels={dateLabels} compact />
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={!draftReady}
                    onClick={() => {
                      onDate(item.id, { date: draft.precision === "none" ? null : draft.value, approx: draft.approx });
                      setEditing(null);
                    }}
                    className="btn-primary rounded-full px-4 py-1.5 text-xs font-medium disabled:opacity-40"
                  >
                    {m.applyDate}
                  </button>
                  <button type="button" onClick={() => setEditing(null)} className="text-xs text-soft hover:text-ink">
                    {m.cancel}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <SpotPicker
                  lang={lang}
                  up
                  known={places}
                  initial={item.place ?? ""}
                  autoFocus
                  onPick={(choice) => {
                    onPlace(item.id, choice);
                    setEditing(null);
                  }}
                  onCancel={() => setEditing(null)}
                />
                <div className="flex items-center gap-3">
                  {(item.place || item.spot) && (
                    <button
                      type="button"
                      onClick={() => {
                        onPlace(item.id, null);
                        setEditing(null);
                      }}
                      className="text-xs text-soft hover:text-ink"
                    >
                      {m.noPlace}
                    </button>
                  )}
                  <button type="button" onClick={() => setEditing(null)} className="text-xs text-soft hover:text-ink">
                    {m.cancel}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        <textarea
          dir="auto"
          rows={2}
          value={wordsOf(item)}
          onChange={(event) => onWords(item.id, event.target.value)}
          placeholder={m.wordsPlaceholder}
          aria-label={m.wordsPlaceholder}
          maxLength={4000}
          className="mt-2 w-full resize-none rounded-xl bg-white/10 px-3 py-2 text-[15px] leading-snug text-white placeholder:text-white/40 focus:bg-white/15 focus:outline-none"
        />
      </div>
      <div className="flex items-center justify-center gap-2 px-4 pt-3 sm:gap-3" style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}>
        <button
          type="button"
          onClick={() => go(-1)}
          disabled={index === 0}
          aria-label={m.prevPhoto}
          className="inline-flex h-12 items-center gap-1.5 rounded-full bg-white/10 px-3.5 text-sm font-semibold hover:bg-white/20 disabled:opacity-30"
        >
          {chevron(false)}
          <span className="hidden sm:inline">{m.prevPhoto}</span>
        </button>
        <button
          type="button"
          onClick={() => decide(false)}
          aria-pressed={out}
          className={`rounded-full px-6 py-3 text-base font-bold ${out ? "bg-red-600 text-white" : "bg-white/12 text-white hover:bg-white/20"}`}
        >
          ✗ {m.leave}
        </button>
        <button
          type="button"
          onClick={() => decide(true)}
          aria-pressed={keep}
          className={`rounded-full px-6 py-3 text-base font-bold ${keep ? "bg-emerald-600 text-white" : "bg-white/12 text-white hover:bg-white/20"}`}
        >
          ✓ {m.keep}
        </button>
        <button
          type="button"
          onClick={() => go(1)}
          disabled={index === list.length - 1}
          aria-label={m.nextPhoto}
          className="inline-flex h-12 items-center gap-1.5 rounded-full bg-white/10 px-3.5 text-sm font-semibold hover:bg-white/20 disabled:opacity-30"
        >
          <span className="hidden sm:inline">{m.nextPhoto}</span>
          {chevron(true)}
        </button>
      </div>
    </div>,
    document.body,
  );
}
