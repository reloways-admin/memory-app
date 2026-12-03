"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { VIDEO_BAR } from "./UpClose";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import type { ThreadItem } from "@/lib/thread";
import { ChatThread } from "./ChatThread";
import { translateRefs } from "@/app/actions";
import { guessLang } from "@/lib/lang-guess";

/**
 * Small pieces of "Up close" (components/UpClose.tsx, app/m/[id]): sharing a memory's link, asking
 * when an undated one was, a long story opened in place, and a chat moment's first messages.
 */

/** The memory's own address: the phone's share sheet, or copied on a computer. */
export function ShareButton({ lang, title }: { lang: Lang; title?: string }) {
  const t = MESSAGES[lang].upClose;
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = window.location.href.split("#")[0];
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ url, title });
      } catch {
        // Closed without choosing.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // No clipboard: the address bar still holds the link.
    }
  };
  return (
    <button type="button" onClick={share} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3.5 py-2 text-sm text-soft hover:text-ink">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
      </svg>
      <span role={copied ? "status" : undefined}>{copied ? t.copied : t.share}</span>
    </button>
  );
}

function subscribeStorage(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

/**
 * "When was this?" on a memory without a date, for those who may edit it. "I don't know" hides it
 * for that memory, on this device.
 */
export function WhenWasThis({ lang, memoryId }: { lang: Lang; memoryId: string }) {
  const t = MESSAGES[lang].upClose;
  const key = `when-hidden:${memoryId}`;
  const [dismissed, setHidden] = useState(false);
  // Hidden on the server and until this device's answer is read.
  const stored = useSyncExternalStore(
    subscribeStorage,
    () => {
      try {
        return window.localStorage.getItem(key) === "1";
      } catch {
        return false;
      }
    },
    () => true,
  );
  if (dismissed || stored) return null;
  return (
    <div className="rounded-[18px] bg-glow-soft p-4">
      <p className="font-semibold">{t.whenTitle}</p>
      <p className="mt-1 text-sm text-soft">{t.whenBody}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Link href={`/m/${memoryId}/edit`} className="btn-primary rounded-full px-4 py-2 text-sm font-medium">
          {t.whenGive}
        </Link>
        <button
          type="button"
          onClick={() => {
            setHidden(true);
            try {
              window.localStorage.setItem(key, "1");
            } catch {
              // Nowhere to remember it: hidden until the page is opened again.
            }
          }}
          className="rounded-full px-4 py-2 text-sm font-medium text-soft hover:text-ink"
        >
          {t.whenDontKnow}
        </button>
      </div>
    </div>
  );
}

/** A long text shows its first part; "Read all" opens the rest in place. */
export function Expandable({ lang, children, lines = 14 }: { lang: Lang; children: ReactNode; lines?: number }) {
  const t = MESSAGES[lang].upClose;
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const element = box.current;
    if (element) setLong(element.scrollHeight > element.clientHeight + 8);
  }, []);
  return (
    <div>
      <div
        ref={box}
        className={open ? "" : "relative overflow-hidden"}
        style={open ? undefined : { maxHeight: `${lines * 1.8}em` }}
      >
        {children}
        {!open && long && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-card to-transparent" />}
      </div>
      {!open && long && (
        <button type="button" onClick={() => setOpen(true)} className="mt-3 text-sm font-semibold text-glow hover:underline">
          {t.readAll}
        </button>
      )}
    </div>
  );
}

/** A chat moment: its first messages, and all of them one tap away. */
/**
 * A chat moment, Up close. Its messages show in the reader's language where translations are kept
 * (made into all three languages when it was published, lib/translate.ts "memory.message"), with
 * "show original" under them, in the same place; one still missing is made on the spot.
 */
export function ChatMoment({
  lang,
  thread,
  first = 6,
  faces,
  memoryId,
  kept,
  canTranslate = false,
}: {
  lang: Lang;
  thread: ThreadItem[];
  first?: number;
  faces?: Record<string, string | null>;
  memoryId?: string;
  kept?: Record<string, string>;
  canTranslate?: boolean;
}) {
  const t = MESSAGES[lang];
  const [all, setAll] = useState(thread.length <= first + 1);
  const keyOf = (index: number) => `memory.message:${memoryId}-${index}`;
  const worded = memoryId ? thread.flatMap((message, index) => (message.text?.trim() ? [{ index, text: message.text }] : [])) : [];
  // Messages not in my language, and those of them without a translation yet. A short one ("Ja, safe",
  // "Danke") has no sure language: it is asked for too, unless it is written in my language's letters
  // (the AI gives back unchanged whatever is already in my language).
  const foreign = worded.filter((message) => {
    const guess = guessLang(message.text);
    if (guess) return guess !== lang;
    const hebrew = /[\u0590-\u05FF]/.test(message.text);
    return lang === "he" ? !hebrew : hebrew || /\p{L}/u.test(message.text);
  });
  const [texts, setTexts] = useState<Record<string, string>>(() => kept ?? {});
  const differs = (map: Record<string, string>) => worded.some((message) => (map[keyOf(message.index)]?.trim() ?? message.text.trim()) !== message.text.trim());
  // In my language from the start: kept translations at once, missing ones made on the spot.
  const [showing, setShowing] = useState(() => differs(kept ?? {}) || (canTranslate && foreign.length > 0));
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const missing = foreign.filter((message) => !texts[keyOf(message.index)]);
  const source = foreign.map((message) => guessLang(message.text)).find(Boolean) ?? null;

  const retried = useRef(false);
  const fetchMissing = async (): Promise<boolean> => {
    if (!memoryId || missing.length === 0) return true;
    setPending(true);
    setFailed(false);
    const result = await translateRefs(
      missing.map((message) => ({ kind: "memory.message" as const, id: `${memoryId}-${message.index}` })),
      lang,
    ).catch(() => ({ ok: false as const, error: "failed" }));
    setPending(false);
    if (!result.ok) {
      // A request cut off while the page was still settling is tried once more, a moment later.
      if (!retried.current) {
        retried.current = true;
        window.setTimeout(() => void fetchMissing(), 1500);
      } else setFailed(true);
      return false;
    }
    setTexts((before) => ({ ...before, ...result.texts }));
    return true;
  };

  // Showing translations, but some messages have none yet: made now (kept for everyone, in all three languages).
  const asked = useRef(false);
  useEffect(() => {
    if (!showing || !canTranslate || asked.current || missing.length === 0) return;
    asked.current = true;
    void fetchMissing();
    // Once, when the moment opens in translation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showing]);

  const shown = showing
    ? thread.map((message, index) => {
        const translated = message.text ? texts[keyOf(index)]?.trim() : undefined;
        return translated && translated !== message.text?.trim() ? { ...message, text: translated } : message;
      })
    : thread;

  return (
    <div>
      <ChatThread lang={lang} thread={shown} limit={all ? undefined : first} faces={faces} />
      {!all && (
        <button type="button" onClick={() => setAll(true)} className="mt-4 text-sm font-semibold text-glow hover:underline">
          {t.upClose.showAll(thread.length)}
        </button>
      )}
      {(differs(texts) || (canTranslate && missing.length > 0)) && (
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-faint">
          {showing && source && <span>{t.translate.from(t.translate.langNames[source] ?? source)}</span>}
          <button
            type="button"
            disabled={pending}
            onClick={async () => {
              if (showing) return setShowing(false);
              if (canTranslate && missing.length > 0) {
                asked.current = true;
                if (!(await fetchMissing())) return;
              }
              setShowing(true);
            }}
            className="font-medium text-soft underline-offset-2 hover:text-ink hover:underline disabled:opacity-60"
          >
            {pending ? t.translate.working : showing ? t.translate.original : t.translate.button}
          </button>
          {failed && <span>{t.translate.failed}</span>}
        </p>
      )}
    </div>
  );
}

/**
 * A video kept here, Up close. On an iPhone the video takes every touch on it for its own player,
 * so a sideways swipe on it never reached the page (to the next memory). A clear layer lies over
 * it, all but its own bar at the bottom (play, the time line, full screen): a swipe on the layer
 * moves through time, a tap plays or pauses.
 */
export function UpCloseVideo({ src, poster, width, height, style, className }: { src: string; poster?: string; width?: number; height?: number; style?: CSSProperties; className?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [box, setBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const measure = () => setBox({ left: element.offsetLeft, top: element.offsetTop, width: element.offsetWidth, height: element.offsetHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    element.addEventListener("loadedmetadata", measure);
    return () => {
      observer.disconnect();
      element.removeEventListener("loadedmetadata", measure);
    };
  }, []);
  const toggle = () => {
    const element = video.current;
    if (!element) return;
    if (element.paused) void element.play().catch(() => {});
    else element.pause();
  };
  return (
    <>
      <video ref={video} controls playsInline preload="metadata" poster={poster} src={src} width={width} height={height} style={style} className={className} />
      {box && box.height > VIDEO_BAR && (
        <div
          data-video-layer
          aria-hidden="true"
          onClick={toggle}
          className="absolute cursor-pointer"
          style={{ left: box.left, top: box.top, width: box.width, height: box.height - VIDEO_BAR }}
        />
      )}
    </>
  );
}
