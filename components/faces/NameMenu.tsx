"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { createPerson } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

export type NameOption = { id: string; name: string; note?: string };

/** Below this width the list opens as a sheet from the bottom, as on an iPhone. */
const PHONE = "(max-width: 767px)";

/**
 * Who a face is, as one quiet menu (the faces sheet on "Don't match", and a photo's faces page): a
 * tap on the name opens the list, the photo's own names first, then everyone; a word narrows it, and
 * a name nobody has yet can be added (a new card, app/actions.ts: createPerson). Choosing saves at
 * once and closes the list. On a computer the list opens under the name; on a phone, as a sheet from
 * the bottom that stays above the keyboard, closed by a tap outside it, "Close", or pulling it down.
 */
export function NameMenu({
  lang,
  value,
  first,
  all,
  onChoose,
  onCreated,
  disabled,
}: {
  lang: Lang;
  /** Who the face is now, if anyone. */
  value: string | null;
  /** The photo's own names, shown first. */
  first: NameOption[];
  all: NameOption[];
  onChoose: (personId: string) => void;
  /** Lets a new name be added; without it the list only chooses. */
  onCreated?: (person: { id: string; name: string }) => void;
  disabled?: boolean;
}) {
  const t = MESSAGES[lang];
  const f = t.faces;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pending, start] = useTransition();
  const listId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const phone = usePhone();
  const sheet = open && phone;
  const now = [...first, ...all].find((one) => one.id === value);
  const words = query.trim().toLocaleLowerCase(lang);
  const fits = (one: NameOption) => !words || one.name.toLocaleLowerCase(lang).includes(words);
  const firstIds = new Set(first.map((one) => one.id));
  const top = first.filter(fits);
  const rest = all.filter((one) => !firstIds.has(one.id) && fits(one));
  const exact = [...first, ...all].some((one) => one.name.toLocaleLowerCase(lang) === words);

  const close = () => {
    setOpen(false);
    setQuery("");
  };
  const choose = (id: string) => {
    close();
    if (id !== value) onChoose(id);
  };
  const add = () =>
    start(async () => {
      const person = await createPerson(query.trim());
      if (!person) return;
      onCreated?.(person);
      choose(person.id);
    });

  // The sheet: sized to what is visible above the keyboard, the page still behind it, Escape closes.
  const view = useVisibleArea(sheet);
  useEffect(() => {
    if (!sheet) return;
    const root = document.documentElement;
    const was = root.style.overflow;
    root.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        setQuery("");
      }
    };
    window.addEventListener("keydown", onKey);
    const button = trigger.current;
    return () => {
      root.style.overflow = was;
      window.removeEventListener("keydown", onKey);
      button?.focus({ preventScroll: true });
    };
  }, [sheet]);

  // Pulled down by its top, as on an iPhone: far enough, and it closes.
  const pull = useRef<number | null>(null);
  const [down, setDown] = useState(0);

  const row = (one: NameOption) => (
    <li key={one.id} role="option" aria-selected={one.id === value}>
      <button
        type="button"
        onClick={() => choose(one.id)}
        className={`flex w-full items-center gap-2 rounded-[10px] px-3 text-start hover:bg-raised focus-visible:bg-raised ${sheet ? "py-3 text-base" : "py-2.5 text-[15px]"} ${one.id === value ? "font-semibold" : ""}`}
      >
        <span className="min-w-0 flex-1 truncate">
          {one.name}
          {one.note && <span className="ms-1.5 text-xs font-normal text-soft">· {one.note}</span>}
        </span>
        {one.id === value && <span aria-hidden="true">✓</span>}
      </button>
    </li>
  );

  // 16px, so an iPhone doesn't zoom in when it is tapped.
  const search = (
    <input
      type="search"
      value={query}
      onChange={(event) => setQuery(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter" && words) {
          event.preventDefault();
          const only = [...top, ...rest];
          if (only.length === 1) choose(only[0].id);
          else if (!exact && onCreated && !only.length) add();
        }
      }}
      placeholder={onCreated ? f.menuSearchAdd : f.menuSearch}
      aria-label={onCreated ? f.menuSearchAdd : f.menuSearch}
      className="w-full rounded-[10px] bg-raised px-3 py-2 text-base outline-none focus:ring-2 focus:ring-glow"
    />
  );

  const items = (
    <>
      {top.length > 0 && <li role="presentation" className="px-3 pb-1 pt-1 text-xs font-medium text-soft">{f.menuOnPhoto}</li>}
      {top.map(row)}
      {rest.length > 0 && <li role="presentation" className={`px-3 pb-1 text-xs font-medium text-soft ${top.length ? "mt-2 border-t border-line pt-3" : "pt-1"}`}>{f.menuEveryone}</li>}
      {rest.map(row)}
      {words && !exact && onCreated && (
        <li role="presentation">
          <button type="button" disabled={pending} onClick={add} className="mt-1 flex w-full items-center gap-2 rounded-[10px] px-3 py-2.5 text-start text-[15px] font-medium hover:bg-raised disabled:opacity-50">
            <span aria-hidden="true">+</span>
            {f.menuAdd(query.trim())}
          </button>
        </li>
      )}
      {!top.length && !rest.length && !(words && onCreated) && <li role="presentation" className="px-3 py-2.5 text-sm text-soft">{f.menuNone}</li>}
    </>
  );

  // React passes events up through the portal to the page around it (the faces page's swipe to the
  // next face): they end here.
  const stop = (event: { stopPropagation: () => void }) => event.stopPropagation();

  return (
    <div className="mt-3">
      <button
        ref={trigger}
        type="button"
        disabled={disabled || pending}
        aria-expanded={open}
        aria-controls={listId}
        aria-haspopup={phone ? "dialog" : "listbox"}
        onClick={() => (open ? close() : setOpen(true))}
        className="flex w-full items-center justify-between gap-3 rounded-[14px] bg-card px-4 py-3 text-start ring-1 ring-line hover:ring-ink/30 disabled:opacity-50"
      >
        <span className={`truncate ${now ? "font-medium" : "text-soft"}`}>{now ? now.name : f.menuPick}</span>
        <span aria-hidden="true" className={`text-soft transition ${open && !phone ? "rotate-180" : ""}`}>
          ▾
        </span>
      </button>
      {open && !phone && (
        <div id={listId} className="mt-2 rounded-[14px] bg-card p-2 ring-1 ring-line">
          {search}
          <ul role="listbox" aria-label={f.menuPick} className="mt-2 max-h-64 overflow-y-auto">
            {items}
          </ul>
        </div>
      )}
      {sheet &&
        createPortal(
          <div
            className="fixed inset-0 z-50"
            onPointerDown={stop}
            onPointerUp={stop}
            onTouchStart={stop}
            onTouchMove={stop}
            onTouchEnd={stop}
            onClick={stop}
            onKeyDown={stop}
          >
            <div aria-hidden="true" onClick={close} className="sheet-fade absolute inset-0 bg-black/40" />
            <div
              id={listId}
              role="dialog"
              aria-modal="true"
              aria-label={f.menuPick}
              className={`sheet-up absolute inset-x-0 flex flex-col rounded-t-[22px] bg-card shadow-[0_-10px_40px_rgba(0,0,0,0.2)] ${down ? "" : "transition-transform duration-200"}`}
              style={{ bottom: view.bottom, height: view.height, transform: down ? `translateY(${down}px)` : undefined }}
            >
              <div
                className="shrink-0 touch-none px-4 pb-3 pt-2.5"
                onPointerDown={(event) => {
                  if ((event.target as HTMLElement).closest("button")) return;
                  pull.current = event.clientY;
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={(event) => {
                  if (pull.current !== null) setDown(Math.max(0, event.clientY - pull.current));
                }}
                onPointerUp={() => {
                  if (pull.current !== null && down > 90) close();
                  pull.current = null;
                  setDown(0);
                }}
                onPointerCancel={() => {
                  pull.current = null;
                  setDown(0);
                }}
              >
                <span aria-hidden="true" className="mx-auto block h-1.5 w-10 rounded-full bg-line" />
                <div className="mt-2.5 flex items-center justify-between gap-3">
                  <p className="min-w-0 truncate text-lg font-semibold">{now ? now.name : f.menuPick}</p>
                  <button type="button" onClick={close} className="shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium text-soft ring-1 ring-line hover:text-ink">
                    {t.common.close}
                  </button>
                </div>
              </div>
              <div className="shrink-0 px-4">{search}</div>
              <ul role="listbox" aria-label={f.menuPick} className="mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
                {items}
              </ul>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

/** A phone-width screen, followed as it changes (turning the phone). */
function usePhone(): boolean {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const media = window.matchMedia(PHONE);
    const update = () => setPhone(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return phone;
}

/**
 * Where a sheet at the bottom can stand: its height and how far above the screen's bottom, so the
 * keyboard (which an iPhone lays over the page) never covers the search or the names.
 */
function useVisibleArea(on: boolean): { height: number; bottom: number } {
  const [area, setArea] = useState({ height: 480, bottom: 0 });
  useEffect(() => {
    if (!on) return;
    const visible = window.visualViewport;
    const update = () => {
      const tall = visible ? visible.height : window.innerHeight;
      const bottom = visible ? Math.max(0, window.innerHeight - visible.height - visible.offsetTop) : 0;
      setArea({ height: Math.round(Math.min(window.innerHeight * 0.72, tall - 24)), bottom: Math.round(bottom) });
    };
    update();
    visible?.addEventListener("resize", update);
    visible?.addEventListener("scroll", update);
    return () => {
      visible?.removeEventListener("resize", update);
      visible?.removeEventListener("scroll", update);
    };
  }, [on]);
  return area;
}
