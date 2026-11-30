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
 * The family's words, with a quiet "translate" under them: one call for all the parts, kept for
 * everyone, and "show original" to go back. Offered only when the words aren't already in the
 * viewer's language.
 */
export function Translatable({ lang, parts, canTranslate }: { lang: Lang; parts: Part[]; canTranslate: boolean }) {
  const t = MESSAGES[lang];
  const [texts, setTexts] = useState<Record<string, string> | null>(null);
  const [showing, setShowing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const filled = parts.filter((part) => part.text.trim());
  const foreign = filled.some((part) => guessLang(part.text) !== lang);
  const source = filled.map((part) => guessLang(part.text)).find((code) => code && code !== lang) ?? null;

  return (
    <>
      {parts.map((part) => {
        const Tag = part.as ?? "p";
        const key = `${part.kind}:${part.id}`;
        const shown = showing && texts?.[key] ? texts[key] : part.text;
        if (!part.text.trim()) return null;
        return (
          <Tag key={key} className={part.className} lang={showing ? lang : undefined} dir="auto">
            {shown}
          </Tag>
        );
      })}
      {canTranslate && foreign && (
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

/** One button for a whole page: translates every text on it (once), then shows the page translated. */
export function PageTranslate({ lang, refs, active }: { lang: Lang; refs: TextRef[]; active: boolean }) {
  const t = MESSAGES[lang];
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);

  function go(on: boolean) {
    const next = new URLSearchParams(params.toString());
    if (on) next.set("tr", "1");
    else next.delete("tr");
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
