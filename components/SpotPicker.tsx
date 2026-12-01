"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Lang } from "@/lib/dates";
import type { Spot } from "@/lib/geo-shape";
import { MESSAGES } from "@/lib/i18n/messages";

type Suggestion = { id: string; main: string; secondary: string; spot: Spot | null; known?: boolean };
export type SpotChoice = { name: string | null; spot: Spot | null };

/**
 * A place box that finds real places: as someone types, the album's own places that match come
 * first, then real places and addresses from the map service (Google with a key, OpenStreetMap
 * without; app/api/places). Choosing one brings its exact spot (address, point, its page on Google
 * Maps); the last line keeps just the typed words, without a map. Arrows, Enter and Escape work.
 */
export function SpotPicker({
  lang,
  known = [],
  initial = "",
  autoFocus = false,
  className = "",
  onPick,
  onCancel,
  allowTyped = true,
  up = false,
}: {
  lang: Lang;
  /** The album's places (and suggested ones), in the reader's language. */
  known?: string[];
  initial?: string;
  autoFocus?: boolean;
  className?: string;
  onPick: (choice: SpotChoice) => void;
  onCancel?: () => void;
  /** Offer keeping just the typed words (a place without a map). */
  allowTyped?: boolean;
  /** Open the list above the box (near the bottom of the screen). */
  up?: boolean;
}) {
  const m = MESSAGES[lang].spot;
  const [text, setText] = useState(initial);
  const [found, setFound] = useState<{ provider: "google" | "osm" | null; items: Suggestion[] }>({ provider: null, items: [] });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // One search session per box (Google counts a search and its chosen place together).
  const session = useRef("");
  const sessionId = () => (session.current ||= typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `s${Date.now()}`);
  const list = useId();
  const box = useRef<HTMLDivElement>(null);

  // The album's own places that match, first.
  const mine = useMemo(() => {
    const query = text.trim().toLowerCase();
    if (!query) return [];
    return known
      .filter((name) => name.toLowerCase().includes(query))
      .slice(0, 3)
      .map((name): Suggestion => ({ id: `known:${name}`, main: name, secondary: m.inAlbum, spot: null, known: true }));
  }, [known, text, m.inAlbum]);
  const searchable = text.trim().length >= 2 && text.trim() !== initial.trim();
  const options = [...mine, ...(searchable ? found.items : [])];

  useEffect(() => {
    const query = text.trim();
    if (query.length < 2 || query === initial.trim()) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setBusy(true);
      setFailed(false);
      try {
        const response = await fetch(`/api/places?q=${encodeURIComponent(query)}&lang=${lang}&session=${sessionId()}`, { signal: controller.signal });
        if (!response.ok) throw new Error("search");
        const data = (await response.json()) as { provider: "google" | "osm" | null; items: Suggestion[] };
        setFound({ provider: data.provider, items: data.items ?? [] });
        setActive(-1);
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) setFailed(true);
      } finally {
        setBusy(false);
      }
    }, 280);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [text, lang, initial]);

  // A tap outside closes the list.
  useEffect(() => {
    const away = (event: PointerEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, []);

  async function choose(option: Suggestion) {
    setOpen(false);
    if (option.known) return onPick({ name: option.main, spot: null });
    if (option.spot) return onPick({ name: null, spot: option.spot });
    setBusy(true);
    try {
      const response = await fetch(`/api/places?id=${encodeURIComponent(option.id)}&lang=${lang}&session=${sessionId()}`);
      const data = (await response.json()) as { spot?: Spot };
      onPick(data.spot ? { name: null, spot: data.spot } : { name: option.main, spot: null });
    } catch {
      onPick({ name: option.main, spot: null });
    } finally {
      setBusy(false);
    }
  }

  const typedOnly = () => {
    const name = text.trim();
    if (name && allowTyped) onPick({ name, spot: null });
  };
  const total = options.length + (text.trim() && allowTyped ? 1 : 0);

  return (
    <div ref={box} className={`relative ${className}`}>
      <input
        dir="auto"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            setActive((index) => Math.min(total - 1, index + 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((index) => Math.max(-1, index - 1));
          } else if (event.key === "Enter") {
            event.preventDefault();
            if (active >= 0 && active < options.length) void choose(options[active]);
            else typedOnly();
          } else if (event.key === "Escape") {
            if (open) setOpen(false);
            else onCancel?.();
          }
        }}
        placeholder={m.search}
        aria-label={m.search}
        role="combobox"
        aria-expanded={open && total > 0}
        aria-controls={list}
        aria-activedescendant={active >= 0 ? `${list}-${active}` : undefined}
        aria-autocomplete="list"
        maxLength={120}
        autoFocus={autoFocus}
        className="w-full rounded-lg bg-card px-2.5 py-1.5 text-sm ring-1 ring-line focus:outline-none focus:ring-ink"
      />
      {open && (total > 0 || busy || failed) && (
        <div className={`absolute inset-x-0 z-50 overflow-hidden rounded-xl bg-card shadow-[var(--shadow-lift)] ring-1 ring-line ${up ? "bottom-full mb-1" : "top-full mt-1"}`}>
          <ul id={list} role="listbox" className="max-h-72 overflow-y-auto py-1">
            {options.map((option, index) => (
              <li
                key={option.id}
                id={`${list}-${index}`}
                role="option"
                aria-selected={index === active}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => void choose(option)}
                className={`flex cursor-pointer items-start gap-2.5 px-3 py-2 ${index === active ? "bg-raised" : "hover:bg-raised/70"}`}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`mt-0.5 shrink-0 ${option.known ? "text-glow" : "text-soft"}`}>
                  <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
                  <circle cx="12" cy="10" r="2.3" />
                </svg>
                <span className="min-w-0">
                  <bdi className="block truncate text-sm font-medium">{option.main}</bdi>
                  {option.secondary && <bdi className="block truncate text-xs text-soft">{option.secondary}</bdi>}
                </span>
              </li>
            ))}
            {text.trim() && allowTyped && (
              <li
                id={`${list}-${options.length}`}
                role="option"
                aria-selected={active === options.length}
                onPointerDown={(event) => event.preventDefault()}
                onClick={typedOnly}
                className={`cursor-pointer px-3 py-2 text-xs text-soft ${active === options.length ? "bg-raised" : "hover:bg-raised/70"}`}
              >
                {m.typedOnly(text.trim())}
              </li>
            )}
          </ul>
          <p className="border-t border-line px-3 py-1.5 text-[10px] text-soft">
            {busy ? m.searching : failed ? m.failed : found.provider === "google" ? m.byGoogle : found.provider === "osm" ? m.byOsm : ""}
          </p>
        </div>
      )}
    </div>
  );
}
