"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ChevronIcon } from "../Icons";
import { LivePhoto } from "../LivePhoto";

/**
 * A panel at the side of the screen, on the page itself: at the end of the reading direction (the
 * right in German and English, the left in Hebrew), so the list stays where it was and in view on a
 * computer. On a phone it fills the screen. Esc closes it; ↑ and ↓ move to the previous and next.
 */
export function SidePanel({
  label,
  counter,
  onClose,
  onPrev,
  onNext,
  labels,
  children,
}: {
  label: string;
  counter?: string;
  onClose: () => void;
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
  labels: { close: string; previous: string; next: string };
  children: ReactNode;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const moves = useRef({ onClose, onPrev, onNext });
  useEffect(() => {
    moves.current = { onClose, onPrev, onNext };
  });
  useEffect(() => {
    // On a wide screen the page steps aside for the panel (app/globals.css), so the list stays whole beside it.
    document.documentElement.dataset.panel = "open";
    closeRef.current?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (event.key === "Escape") moves.current.onClose();
      else if (event.key === "ArrowDown") moves.current.onNext?.();
      else if (event.key === "ArrowUp") moves.current.onPrev?.();
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      delete document.documentElement.dataset.panel;
    };
  }, []);

  return (
    <aside role="dialog" aria-label={label} className="fixed inset-y-0 end-0 z-[60] flex w-full flex-col bg-paper shadow-[var(--shadow-lift)] ring-1 ring-line sm:w-[min(560px,50vw)]">
      <header className="flex items-center gap-1 border-b border-line px-3 py-2.5">
        <button type="button" onClick={onPrev ?? undefined} disabled={!onPrev} aria-label={labels.previous} title={labels.previous} className="grid h-10 w-10 place-items-center rounded-full text-soft hover:bg-raised hover:text-ink disabled:opacity-30">
          <ChevronIcon dir="back" size={20} />
        </button>
        {counter && <span className="min-w-14 text-center text-sm tabular-nums text-soft">{counter}</span>}
        <button type="button" onClick={onNext ?? undefined} disabled={!onNext} aria-label={labels.next} title={labels.next} className="grid h-10 w-10 place-items-center rounded-full text-soft hover:bg-raised hover:text-ink disabled:opacity-30">
          <ChevronIcon size={20} />
        </button>
        <button ref={closeRef} type="button" onClick={onClose} aria-label={labels.close} title={labels.close} className="ms-auto grid h-10 w-10 place-items-center rounded-full text-2xl leading-none text-soft hover:bg-raised hover:text-ink">
          ×
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
    </aside>
  );
}

/**
 * The photo large in the panel; a video (a round video message too) plays there with its sound; a
 * Live Photo's moving seconds play from its LIVE.
 */
export function PanelMedia({ full, video, clip, liveLabel }: { full: string | null; video: string | null; clip: string | null; liveLabel: string }) {
  if (video) {
    return (
      // The tap that opened the panel lets it start with its sound.
      <video key={video} src={video} poster={full ?? undefined} controls autoPlay playsInline preload="metadata" className="max-h-[62dvh] w-full bg-black object-contain" />
    );
  }
  if (!full) return null;
  return (
    <div className="relative bg-raised">
      <LivePhoto key={full} src={full} clip={clip} alt="" label={liveLabel} className="mx-auto max-h-[62dvh] w-full object-contain" />
    </div>
  );
}
