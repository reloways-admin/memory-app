"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { translateRefs } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import type { TextKind, TextRef } from "@/lib/translate";

/**
 * "To review" in the reader's language: what the chats said and what the AI wrote
 * about it, translated with one switch, so a list in another language can be read and decided quickly.
 * Only what is drawn is translated, a few dozen at a time as the list is scrolled (components/Near.tsx
 * draws only what is near the screen), and each translation is kept for everyone in all three
 * languages (app/actions.ts: translateRefs). The switch is remembered on this device.
 */
type Context = {
  on: boolean;
  /** The words in the reader's language when the switch is on and the translation has come; else the original. */
  text: (kind: TextKind, id: string, original: string) => string;
  /** Whether a translation is shown for these words. */
  shown: (kind: TextKind, id: string, original: string) => boolean;
  want: (refs: (TextRef & { text: string })[]) => void;
};

const Translation = createContext<Context>({ on: false, text: (_kind, _id, original) => original, shown: () => false, want: () => {} });

const KEY = "memory:reviewTranslate";
const keyOf = (kind: TextKind, id: string, text: string) => `${kind}:${id}\n${text.trim()}`;
const BATCH = 60;

export function useReviewTranslation(): Context {
  return useContext(Translation);
}

export function ReviewTranslation({ lang, enabled, children }: { lang: Lang; enabled: boolean; children: ReactNode }) {
  const t = MESSAGES[lang];
  const [on, setOn] = useState(false);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const asked = useRef(new Set<string>());
  const queue = useRef<(TextRef & { text: string })[]>([]);
  const running = useRef(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    try {
      // Read after the first drawing, so the server's page and the browser's agree.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (enabled && window.localStorage.getItem(KEY) === "1") setOn(true);
    } catch {
      // Without storage the switch starts off.
    }
  }, [enabled]);

  const run = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setWorking(true);
    while (queue.current.length) {
      const batch = queue.current.splice(0, BATCH);
      const result = await translateRefs(
        batch.map(({ kind, id }) => ({ kind, id })),
        lang,
      ).catch(() => ({ ok: false as const, error: "failed" }));
      if (result.ok) {
        const found: Record<string, string> = {};
        for (const ref of batch) {
          const translated = result.texts[`${ref.kind}:${ref.id}`];
          if (translated) found[keyOf(ref.kind, ref.id, ref.text)] = translated;
        }
        setTexts((before) => ({ ...before, ...found }));
      } else {
        setFailed(true);
        // Asked again the next time these words are drawn.
        for (const ref of batch) asked.current.delete(keyOf(ref.kind, ref.id, ref.text));
      }
    }
    running.current = false;
    setWorking(false);
  }, [lang]);

  const want = useCallback(
    (refs: (TextRef & { text: string })[]) => {
      if (!on) return;
      for (const ref of refs) {
        const key = keyOf(ref.kind, ref.id, ref.text);
        if (asked.current.has(key)) continue;
        asked.current.add(key);
        queue.current.push(ref);
      }
      if (timer.current === null && queue.current.length) {
        timer.current = window.setTimeout(() => {
          timer.current = null;
          void run();
        }, 150);
      }
    },
    [on, run],
  );

  const value = useMemo<Context>(() => {
    const found = (kind: TextKind, id: string, original: string) => {
      const translated = on ? texts[keyOf(kind, id, original)]?.trim() : undefined;
      return translated && translated !== original.trim() ? translated : null;
    };
    return {
      on,
      text: (kind, id, original) => found(kind, id, original) ?? original,
      shown: (kind, id, original) => found(kind, id, original) !== null,
      want,
    };
  }, [on, texts, want]);

  const flip = () => {
    const next = !on;
    setOn(next);
    setFailed(false);
    try {
      if (next) window.localStorage.setItem(KEY, "1");
      else window.localStorage.removeItem(KEY);
    } catch {
      // Kept for this visit only.
    }
  };

  return (
    <Translation.Provider value={value}>
      {enabled && (
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={flip}
            aria-pressed={on}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium ring-1 ${on ? "bg-ink text-paper ring-ink" : "bg-card text-ink ring-line hover:ring-ink/40"}`}
          >
            {on ? t.translate.original : t.translate.pageButton}
          </button>
          {on && working && <span className="text-xs text-faint">{t.translate.working}</span>}
          {on && failed && !working && <span className="text-xs text-faint">{t.translate.failed}</span>}
        </div>
      )}
      {children}
    </Translation.Provider>
  );
}

/** Asks for the translation of these words while drawn, when the switch is on. Draws nothing. */
export function Wants({ refs }: { refs: (TextRef & { text: string | null | undefined })[] }) {
  const { on, want } = useReviewTranslation();
  const key = refs.map((ref) => `${ref.kind}:${ref.id}:${ref.text ?? ""}`).join("\n");
  useEffect(() => {
    if (on) want(refs.flatMap(({ kind, id, text }) => (text?.trim() ? [{ kind, id, text }] : [])));
    // The refs are the same while their keys are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, want, key]);
  return null;
}
