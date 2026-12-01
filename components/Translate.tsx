"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { translateRefs } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { guessLang } from "@/lib/lang-guess";
import type { TextKind, TextRef } from "@/lib/translate";

export type Part = { kind: TextKind; id: string; text: string; className?: string; as?: "p" | "h1" | "h2" | "h3" };

/**
 * The family's words in the reader's language. A translation kept already (made in the background
 * when the words were saved, lib/translate-run.ts) shows at once, with "show original" under it.
 * Without one yet, a quiet "translate" makes it now: one call for all the parts, kept for everyone.
 * Offered only when the words aren't already in the reader's language.
 */
export function Translatable({ lang, parts, canTranslate, kept }: { lang: Lang; parts: Part[]; canTranslate: boolean; kept?: Record<string, string> }) {
  const t = MESSAGES[lang];
  const filled = parts.filter((part) => part.text.trim());
  // Whether a set of translations changes anything here (a text already in this language maps to itself).
  const changes = (map: Record<string, string> | null | undefined) =>
    !!map && filled.some((part) => (map[`${part.kind}:${part.id}`]?.trim() ?? part.text.trim()) !== part.text.trim());
  const [texts, setTexts] = useState<Record<string, string> | null>(() => (changes(kept) ? kept! : null));
  const [showing, setShowing] = useState(() => changes(kept));
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const foreign = filled.some((part) => guessLang(part.text) !== lang);
  const source = filled.map((part) => guessLang(part.text)).find((code) => code && code !== lang) ?? null;

  return (
    <>
      {parts.map((part) => {
        const Tag = part.as ?? "p";
        const key = `${part.kind}:${part.id}`;
        const translated = showing && texts?.[key] ? texts[key] : null;
        if (!part.text.trim()) return null;
        return (
          <Tag key={key} className={part.className} lang={translated ? lang : undefined} dir="auto">
            {translated ?? part.text}
          </Tag>
        );
      })}
      {(changes(texts) || (canTranslate && foreign)) && (
        <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-faint">
          {showing && source && <span>{t.translate.from(t.translate.langNames[source] ?? source)}</span>}
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (showing) {
                setShowing(false);
                return;
              }
              if (texts) {
                setShowing(true);
                return;
              }
              setFailed(false);
              start(async () => {
                const refs: TextRef[] = filled.map((part) => ({ kind: part.kind, id: part.id }));
                const result = await translateRefs(refs, lang);
                if (result.ok) {
                  setTexts(result.texts);
                  setShowing(true);
                } else setFailed(true);
              });
            }}
            className="font-medium text-soft underline-offset-2 hover:text-ink hover:underline disabled:opacity-60"
          >
            {pending ? t.translate.working : showing ? t.translate.original : t.translate.button}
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
