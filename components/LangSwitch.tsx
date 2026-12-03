"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { setLanguage } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { LANGS, MESSAGES } from "@/lib/i18n/messages";
import { GlobeIcon } from "./Icons";

/** Short, in each language's own letters, for the top bar. */
const SHORT: Record<Lang, string> = { he: "עב", de: "DE", en: "EN" };
/** In the order people look for them on this site: Hebrew, German, English. */
const ORDER: Lang[] = ["he", "de", "en"].filter((code): code is Lang => (LANGS as readonly string[]).includes(code));

/**
 * The site's language, one tap away on every page: a globe with the language now, opening the three
 * languages each written in its own letters (not flags: a flag is a country, not a language). The
 * choice is kept for the person (app/actions.ts: setLanguage) and, before signing in, on the device.
 */
export function LangSwitch({ lang, label }: { lang: Lang; label: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((now) => !now)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`${label}: ${MESSAGES[lang].langName}`}
        title={label}
        disabled={pending}
        className="flex h-9 items-center gap-1 rounded-full px-2.5 text-sm font-medium text-soft ring-1 ring-line hover:text-ink disabled:opacity-60"
      >
        <GlobeIcon size={17} />
        <span>{SHORT[lang]}</span>
      </button>
      {open && (
        <div role="menu" aria-label={label} className="absolute end-0 top-11 z-50 min-w-36 overflow-hidden rounded-2xl bg-card p-1 shadow-[var(--shadow-lift)] ring-1 ring-line">
          {ORDER.map((code) => (
            <button
              key={code}
              type="button"
              role="menuitemradio"
              aria-checked={code === lang}
              lang={code}
              dir={code === "he" ? "rtl" : "ltr"}
              onClick={() => {
                setOpen(false);
                if (code !== lang) start(() => setLanguage(code));
              }}
              className={`block w-full rounded-xl px-4 py-2.5 text-start text-[15px] ${code === lang ? "bg-raised font-semibold" : "hover:bg-raised"}`}
            >
              {MESSAGES[code].langName}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Before signing in (an invitation, the sign-in page): the three languages in plain sight above the
 * page, so whoever comes sees at once that it can speak theirs.
 */
export function LangChoice({ lang, label }: { lang: Lang; label: string }) {
  const [pending, start] = useTransition();
  return (
    <nav aria-label={label} className="flex items-center justify-center gap-1 text-sm">
      <GlobeIcon size={16} className="me-1 text-soft" aria-hidden="true" />
      {ORDER.map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-current={code === lang ? "true" : undefined}
          disabled={pending}
          onClick={() => code !== lang && start(() => setLanguage(code))}
          className={`rounded-full px-3 py-1.5 ${code === lang ? "bg-ink font-medium text-paper" : "text-soft hover:text-ink"} disabled:opacity-60`}
        >
          {MESSAGES[code].langName}
        </button>
      ))}
    </nav>
  );
}
