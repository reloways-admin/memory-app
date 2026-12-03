"use client";

import { useEffect, useState, useTransition } from "react";
import { chooseView } from "@/app/calm-actions";
import { AudioPlayer } from "./AudioPlayer";
import { ChevronIcon } from "./Icons";

export type CalmItem = {
  id: string;
  kind: "photo" | "video" | "audio" | "story" | "chat";
  thumb: string | null;
  full: string | null;
  /** A story's title, over its words. */
  title: string | null;
  /** Its words, in the reader's language where kept. */
  words: string;
  /** Who wrote a story. */
  author: string | null;
  date: string | null;
  ratio: number;
  audio?: { src: string; peaks: number[] | null; duration: number | null; own: boolean } | null;
  /** Kept for a few people only: "only for you", or whom it is for. */
  only: string | null;
};
export type CalmGroupView = { name: string | null; items: CalmItem[] };
export type CalmYear = { year: number | null; label: string; groups: CalmGroupView[] };

type Labels = {
  close: string;
  previous: string;
  next: string;
  audio: { play: string; pause: string; cantPlay: string; download: string; seek: string };
};

function OnlyTag({ text }: { text: string | null }) {
  if (!text) return null;
  return <span className="mt-2 inline-block rounded-full bg-glow-soft px-2.5 py-0.5 text-[11px] font-semibold text-[#8a4b00] dark:text-glow">{text}</span>;
}

/**
 * The quiet selection, as the family sees it first (lib/calm.ts): year by year, the events by
 * name, the chosen photos (large on a tap, on this page), the family's words as they wrote them,
 * a voice message only when an admin chose one. No counts, no lists to work through.
 */
export function CalmList({ years, labels }: { years: CalmYear[]; labels: Labels }) {
  const photos = years.flatMap((year) => year.groups.flatMap((group) => group.items.filter((item) => item.full && item.kind !== "audio")));
  const [open, setOpen] = useState<number | null>(null);

  return (
    <>
      <div className="mt-14 space-y-16">
        {years.map((year) => (
          <section key={year.label} aria-label={year.label}>
            <h2 className="font-display text-4xl tracking-tight text-ink/90 md:text-5xl">{year.label}</h2>
            <div className="mt-6 space-y-10">
              {year.groups.map((group, index) => {
                // One photo large, at its own shape; two side by side; more in a grid.
                const shown = group.items.filter((item) => item.full && item.kind !== "audio").length;
                const single = shown === 1;
                const grid = single ? "max-w-2xl grid-cols-1" : shown === 2 ? "grid-cols-2" : "grid-cols-2 md:grid-cols-3";
                return (
                  <div key={`${group.name ?? "rest"}-${index}`}>
                    {group.name && (
                      <h3 dir="auto" className="mb-4 text-lg font-medium text-soft">
                        {group.name}
                      </h3>
                    )}
                    <div className={`grid gap-3 md:gap-4 ${grid}`}>
                      {group.items.map((item) =>
                        item.kind === "audio" && item.audio ? (
                          <div key={item.id} className="col-span-full rounded-[20px] bg-card p-4 ring-1 ring-line">
                            <AudioPlayer src={item.audio.src} peaks={item.audio.peaks} duration={item.audio.duration} own={item.audio.own} soft title={item.words} labels={labels.audio} />
                            {item.date && <p className="mt-2 text-xs text-faint">{item.date}</p>}
                            <OnlyTag text={item.only} />
                          </div>
                        ) : item.full ? (
                          <figure key={item.id}>
                            <button type="button" onClick={() => setOpen(photos.findIndex((photo) => photo.id === item.id))} className="block w-full cursor-zoom-in overflow-hidden rounded-[18px] bg-print">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={single ? item.full : (item.thumb ?? item.full)}
                                alt={item.words.slice(0, 120)}
                                loading="lazy"
                                style={single ? { aspectRatio: String(Math.min(1.6, Math.max(0.7, item.ratio))) } : undefined}
                                className={`w-full object-cover transition-transform duration-500 hover:scale-[1.02] ${single ? "" : "aspect-[4/5]"}`}
                              />
                            </button>
                            {(item.words || item.date || item.only) && (
                              <figcaption className="mt-2 px-1">
                                {item.words && (
                                  <span dir="auto" className="line-clamp-2 block text-sm leading-snug text-ink/80">
                                    {item.words}
                                  </span>
                                )}
                                {item.date && <span className="mt-0.5 block text-xs text-faint">{item.date}</span>}
                                <OnlyTag text={item.only} />
                              </figcaption>
                            )}
                          </figure>
                        ) : item.words ? (
                          // Words the family wrote: as written, in full.
                          <blockquote key={item.id} className="col-span-full max-w-2xl rounded-[20px] bg-card p-5 ring-1 ring-line md:p-6">
                            {item.title && (
                              <p dir="auto" className="mb-2 text-lg font-semibold">
                                {item.title}
                              </p>
                            )}
                            <p dir="auto" className="words whitespace-pre-line text-[16px] leading-relaxed text-ink/85">
                              {item.words}
                            </p>
                            {(item.author || item.date) && <p className="mt-3 text-xs text-faint">{[item.author, item.date].filter(Boolean).join(" · ")}</p>}
                            <OnlyTag text={item.only} />
                          </blockquote>
                        ) : null,
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {open !== null && photos[open] && (
        <CalmViewer
          photo={photos[open]}
          onClose={() => setOpen(null)}
          onPrev={open > 0 ? () => setOpen(open - 1) : null}
          onNext={open < photos.length - 1 ? () => setOpen(open + 1) : null}
          labels={labels}
        />
      )}
    </>
  );
}

/** All the memories, quietly at the end: only for whoever may see them (app/calm-actions.ts: chooseView). */
export function CalmLeave({ label, hint }: { label: string; hint: string }) {
  const [pending, start] = useTransition();
  return (
    <div className="mt-24 border-t border-line pt-8 text-center">
      <button
        type="button"
        disabled={pending}
        onClick={() => start(() => chooseView("all"))}
        className="rounded-full px-5 py-2.5 text-sm font-medium text-soft ring-1 ring-line hover:text-ink disabled:opacity-60"
      >
        {label}
      </button>
      <p className="mx-auto mt-3 max-w-sm text-xs text-faint">{hint}</p>
    </div>
  );
}

/** A photo large, over the page: its words and day under it; arrows, a swipe or the keys move. */
function CalmViewer({ photo, onClose, onPrev, onNext, labels }: { photo: CalmItem; onClose: () => void; onPrev: (() => void) | null; onNext: (() => void) | null; labels: Labels }) {
  const [startX, setStartX] = useState<number | null>(null);
  useEffect(() => {
    const before = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      const rtl = document.documentElement.dir === "rtl";
      if (event.key === "ArrowRight") (rtl ? onNext : onPrev)?.();
      if (event.key === "ArrowLeft") (rtl ? onPrev : onNext)?.();
    };
    window.addEventListener("keydown", key);
    return () => {
      document.documentElement.style.overflow = before;
      window.removeEventListener("keydown", key);
    };
  }, [onClose, onPrev, onNext]);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={photo.words.slice(0, 80) || photo.date || ""}
      className="fixed inset-0 z-[70] flex flex-col bg-black/95 text-white"
      onPointerDown={(event) => setStartX(event.clientX)}
      onPointerUp={(event) => {
        if (startX === null) return;
        const dx = event.clientX - startX;
        setStartX(null);
        if (Math.abs(dx) < 50) return;
        const rtl = document.documentElement.dir === "rtl";
        const forward = rtl ? dx > 0 : dx < 0;
        (forward ? onNext : onPrev)?.();
      }}
    >
      <div className="flex items-center justify-end p-3">
        <button type="button" onClick={onClose} aria-label={labels.close} title={labels.close} className="grid h-11 w-11 place-items-center rounded-full text-2xl text-white/80 hover:bg-white/10">
          ×
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo.full ?? photo.thumb ?? ""} alt={photo.words.slice(0, 120)} className="max-h-full max-w-full select-none rounded-[6px] object-contain" draggable={false} />
        {onPrev && (
          <button type="button" onClick={onPrev} aria-label={labels.previous} className="absolute start-2 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 hover:bg-white/20">
            <ChevronIcon dir="back" size={22} />
          </button>
        )}
        {onNext && (
          <button type="button" onClick={onNext} aria-label={labels.next} className="absolute end-2 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 hover:bg-white/20">
            <ChevronIcon size={22} />
          </button>
        )}
      </div>
      <div className="mx-auto w-full max-w-2xl px-6 pb-8 pt-4 text-center">
        {photo.words && (
          <p dir="auto" className="text-[15px] leading-relaxed text-white/90">
            {photo.words}
          </p>
        )}
        {photo.date && <p className="mt-1 text-xs text-white/60">{photo.date}</p>}
      </div>
    </div>
  );
}
