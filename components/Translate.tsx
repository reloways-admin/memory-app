"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { translateRefs } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { readerBlock } from "@/lib/bilingual";
import { guessLang } from "@/lib/lang-guess";
import type { TextKind, TextRef } from "@/lib/translate";

export type Part = { kind: TextKind; id: string; text: string; className?: string; as?: "p" | "h1" | "h2" | "h3" };

/**
 * Whether words are in another language than the reader's. A short text without a sure language
 * ("Danke") counts as foreign unless it is written in the reader's letters (the AI gives back
 * unchanged whatever is already in their language).
 */
export function foreignTo(text: string, lang: Lang): boolean {
  const guess = guessLang(text);
  if (guess) return guess !== lang;
  const hebrew = /[\u0590-\u05FF]/.test(text);
  return lang === "he" ? !hebrew : hebrew || /\p{L}/u.test(text);
}

/**
 * The family's words in the reader's language, by itself: a translation kept already (made in the
 * background when the words were saved, lib/translate-run.ts) shows at once; one still missing is
 * made the moment the words are shown, kept for everyone, and shows when it comes. "Show original"
 * is a tap away. A new language for the page (components/LangSwitch.tsx) starts over in it.
 */
export function Translatable(props: { lang: Lang; parts: Part[]; canTranslate: boolean; kept?: Record<string, string> }) {
  return <TranslatableIn key={props.lang} {...props} />;
}

function TranslatableIn({ lang, parts, canTranslate, kept }: { lang: Lang; parts: Part[]; canTranslate: boolean; kept?: Record<string, string> }) {
  const t = MESSAGES[lang];
  const filled = parts.filter((part) => part.text.trim());
  const keyOf = (part: Part) => `${part.kind}:${part.id}`;
  // Words their writer wrote in two languages: the reader's own part shows as written (lib/bilingual.ts),
  // the whole a tap away. Those need no translation.
  const ownOf = (part: Part) => readerBlock(part.text, lang);
  const owned = filled.filter((part) => ownOf(part));
  const [whole, setWhole] = useState(false);
  const others = filled.filter((part) => !ownOf(part));
  // Whether a set of translations changes anything here (a text already in this language maps to itself).
  const changes = (map: Record<string, string> | null | undefined) => !!map && others.some((part) => (map[keyOf(part)]?.trim() ?? part.text.trim()) !== part.text.trim());
  const foreignParts = others.filter((part) => foreignTo(part.text, lang));
  const foreign = foreignParts.length > 0;
  const [texts, setTexts] = useState<Record<string, string>>(() => kept ?? {});
  const [showing, setShowing] = useState(() => changes(kept) || (canTranslate && foreign));
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const [making, setMaking] = useState(false);
  const source = filled.map((part) => guessLang(part.text)).find((code) => code && code !== lang) ?? null;
  const missing = foreignParts.filter((part) => !texts[keyOf(part)]);

  // Shown in the reader's language, but some words have no translation yet: made now, once.
  const asked = useRef(false);
  useEffect(() => {
    if (!showing || !canTranslate || asked.current || missing.length === 0) return;
    asked.current = true;
    let live = true;
    void Promise.resolve()
      .then(() => live && setMaking(true))
      .then(() => translateRefs(missing.map((part) => ({ kind: part.kind, id: part.id })), lang))
      .then((result) => {
        if (!live) return;
        setMaking(false);
        if (result.ok) setTexts((had) => ({ ...had, ...result.texts }));
        else setFailed(true);
      })
      .catch(() => live && (setMaking(false), setFailed(true)));
    return () => {
      live = false;
    };
    // Once, when the words first show in translation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showing]);

  return (
    <>
      {parts.map((part) => {
        const Tag = part.as ?? "p";
        const key = `${part.kind}:${part.id}`;
        const own = whole ? null : ownOf(part);
        const translated = !own && showing && texts[key]?.trim() && texts[key].trim() !== part.text.trim() ? texts[key] : null;
        if (!part.text.trim()) return null;
        return (
          <Tag key={key} className={part.className} lang={translated || own ? lang : undefined} dir="auto">
            {own ?? translated ?? part.text}
          </Tag>
        );
      })}
      {owned.length > 0 && (
        <button type="button" onClick={() => setWhole(!whole)} className="mt-2 block text-xs font-medium text-soft underline-offset-2 hover:text-ink hover:underline">
          {whole ? t.translate.ownOnly : t.translate.allLangs}
        </button>
      )}
      {(changes(texts) || (canTranslate && foreign)) && (
        <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-faint">
          {showing && source && changes(texts) && <span>{t.translate.from(t.translate.langNames[source] ?? source)}</span>}
          <button
            type="button"
            disabled={pending || making}
            onClick={() => {
              if (showing && changes(texts)) {
                setShowing(false);
                return;
              }
              if (!missing.length) {
                setShowing(true);
                return;
              }
              setFailed(false);
              start(async () => {
                const refs: TextRef[] = missing.map((part) => ({ kind: part.kind, id: part.id }));
                const result = await translateRefs(refs, lang);
                if (result.ok) {
                  setTexts((had) => ({ ...had, ...result.texts }));
                  setShowing(true);
                } else setFailed(true);
              });
            }}
            className="font-medium text-soft underline-offset-2 hover:text-ink hover:underline disabled:opacity-60"
          >
            {pending || making ? t.translate.working : showing && changes(texts) ? t.translate.original : t.translate.button}
          </button>
          {failed && <span>{t.translate.failed}</span>}
        </span>
      )}
    </>
  );
}

/**
 * One button for a whole page of memories. The page shows kept translations by default; the button
 * switches to the originals ("?tr=0"), and back, making any translation still missing first.
 */
export function PageTranslate({ lang, refs, active }: { lang: Lang; refs: TextRef[]; active: boolean }) {
  const t = MESSAGES[lang];
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);

  function go(on: boolean) {
    const next = new URLSearchParams(params.toString());
    if (on) next.delete("tr");
    else next.set("tr", "0");
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  if (refs.length === 0) return null;
  return (
    <span className="flex items-center gap-2">
      {failed && <span className="text-xs text-faint">{t.translate.failed}</span>}
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (active) return go(false);
          setFailed(false);
          start(async () => {
            const result = await translateRefs(refs, lang);
            if (result.ok) go(true);
            else setFailed(true);
          });
        }}
        className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium ring-1 ${
          active ? "bg-ink text-paper ring-ink" : "bg-card text-ink ring-line hover:ring-ink/40"
        } disabled:opacity-60`}
      >
        <span aria-hidden="true">文A</span>
        {pending ? t.translate.working : active ? t.translate.original : t.translate.pageButton}
      </button>
    </span>
  );
}
