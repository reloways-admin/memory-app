"use client";

import { useEffect, useRef } from "react";
import { formatDate, parseDate, type Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { LivePhoto } from "@/components/LivePhoto";
import type { InboxItem } from "./InboxReview";

/**
 * One waiting photo or video at full size, to decide quickly: ✓ keep or ✗ leave out, and on to
 * the next. A video plays; a Live Photo plays its moving seconds on a long press or from LIVE.
 * Keys: Y / N (also ט / מ on a Hebrew keyboard), the arrows, Escape. On a phone: swipe.
 */
export function ReviewViewer({
  lang,
  list,
  index,
  selected,
  onChoose,
  onMove,
  onClose,
}: {
  lang: Lang;
  list: InboxItem[];
  index: number;
  selected: Set<string>;
  onChoose: (id: string, keep: boolean) => void;
  onMove: (index: number) => void;
  onClose: () => void;
}) {
  const t = MESSAGES[lang];
  const m = t.import;
  const item = list[index];
  const rtl = lang === "he";
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const go = (step: number) => onMove(Math.max(0, Math.min(list.length - 1, index + step)));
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

  if (!item) return null;
  const keep = selected.has(item.id);
  const date = item.date ? formatDate(parseDate(item.date, item.approx), lang) : m.noDate;
  const note = item.care ? (item.careReason ?? m.care[item.care]) : item.flag ? m.flags[item.flag] : item.reprint ? m.reprint : null;

  return (
    <div role="dialog" aria-modal="true" aria-label={m.viewLarge} className="fixed inset-0 z-[60] flex flex-col bg-[#0b0b0c] text-white">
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
        className="relative flex min-h-0 flex-1 items-center justify-center p-3"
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
        {item.videoUrl ? (
          <video key={item.id} src={item.videoUrl} poster={item.full} controls autoPlay playsInline className="max-h-full max-w-full rounded-[14px] bg-black object-contain" />
        ) : (
          <LivePhoto
            key={item.id}
            src={item.full}
            clip={item.clipUrl}
            alt=""
            label={t.memory.playLive}
            className="max-h-full max-w-full rounded-[14px] object-contain"
            badgeClassName="end-4 top-4"
          />
        )}
      </div>
      <p className="px-4 text-center text-sm text-white/70">
        {[date, note, item.groupSize > 1 && !item.best ? m.similarTitle(item.groupSize, 0).split(" · ")[0] : null].filter(Boolean).join(" · ")}
      </p>
      <div className="safe-bottom flex items-center justify-center gap-3 px-4 pb-5 pt-3">
        <button type="button" onClick={() => go(-1)} disabled={index === 0} aria-label={t.time.prev} className="grid h-12 w-12 place-items-center rounded-full bg-white/10 text-xl hover:bg-white/20 disabled:opacity-30">
          {rtl ? "›" : "‹"}
        </button>
        <button
          type="button"
          onClick={() => decide(false)}
          aria-pressed={!keep}
          className={`rounded-full px-6 py-3 text-base font-bold ${!keep ? "bg-red-600 text-white" : "bg-white/12 text-white hover:bg-white/20"}`}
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
        <button type="button" onClick={() => go(1)} disabled={index === list.length - 1} aria-label={t.time.next} className="grid h-12 w-12 place-items-center rounded-full bg-white/10 text-xl hover:bg-white/20 disabled:opacity-30">
          {rtl ? "‹" : "›"}
        </button>
      </div>
    </div>
  );
}
