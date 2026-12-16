"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, use, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { translateRefs } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { readerBlock } from "@/lib/bilingual";
import { guessLang } from "@/lib/lang-guess";
import { tagsFrom } from "@/lib/tag-list";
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

type Props = { lang: Lang; parts: Part[]; canTranslate: boolean; kept?: Record<string, string> };

/** The state behind a set of words shown in the reader's language: what each part shows, and the switch to the original. */
function useTranslated({ lang, parts, canTranslate, kept }: Props) {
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

  const changed = changes(texts);
  const toggle = () => {
    if (showing && changed) {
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
  };

  /** What a part shows: the reader's own part of it, its translation, or the words as written. */
  const view = (part: Part) => {
    const own = whole ? null : ownOf(part);
    const key = keyOf(part);
    const translated = !own && showing && texts[key]?.trim() && texts[key].trim() !== part.text.trim() ? texts[key] : null;
    return { text: own ?? translated ?? part.text, inLang: !!(translated || own) };
  };

  return {
    t,
    lang,
    parts,
    view,
    owned: owned.length > 0,
    whole,
    flipWhole: () => setWhole((was) => !was),
    // Something to switch: a translation that changes the words, or words in another language.
    canSwitch: changed || (canTranslate && foreign),
    from: showing && source && changed ? (t.translate.langNames[source] ?? source) : null,
    busy: pending || making,
    original: showing && changed,
    failed,
    toggle,
  };
}

type Translated = ReturnType<typeof useTranslated>;

/** "Translated from German · Show original" (or "Translate"), and the note when it failed. */
function SwitchLine({ state, className }: { state: Translated; className: string }) {
  const { t } = state;
  return (
    <span className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-faint ${className}`}>
      {state.from && <span>{t.translate.from(state.from)}</span>}
      <button type="button" disabled={state.busy} onClick={state.toggle} className="font-medium text-soft underline-offset-2 hover:text-ink hover:underline disabled:opacity-60">
        {state.busy ? t.translate.working : state.original ? t.translate.original : t.translate.button}
      </button>
      {state.failed && <span>{t.translate.failed}</span>}
    </span>
  );
}

/** "Only my language" / "All languages", for words written in two languages. */
function WholeButton({ state, className }: { state: Translated; className: string }) {
  return (
    <button type="button" onClick={state.flipWhole} className={`block text-xs font-medium text-soft underline-offset-2 hover:text-ink hover:underline ${className}`}>
      {state.whole ? state.t.translate.ownOnly : state.t.translate.allLangs}
    </button>
  );
}

function TranslatableIn(props: Props) {
  const state = useTranslated(props);
  return (
    <>
      {props.parts.map((part) => {
        if (!part.text.trim()) return null;
        const Tag = part.as ?? "p";
        const shown = state.view(part);
        return (
          <Tag key={`${part.kind}:${part.id}`} className={part.className} lang={shown.inLang ? props.lang : undefined} dir="auto">
            {shown.text}
          </Tag>
        );
      })}
      {state.owned && <WholeButton state={state} className="mt-2" />}
      {state.canSwitch && <SwitchLine state={state} className="mt-2" />}
    </>
  );
}

const Scope = createContext<Translated | null>(null);

/**
 * The same, for words spread over a page (a memory's title, its words and its keywords): each shows
 * where it stands (TranslatedPart, TranslatedTags), and one line elsewhere switches them all
 * between the reader's language and the original (TranslateRow).
 */
export function TranslateScope(props: Props & { children: ReactNode }) {
  return <ScopeIn key={props.lang} {...props} />;
}

function ScopeIn({ children, ...props }: Props & { children: ReactNode }) {
  const state = useTranslated(props);
  return <Scope.Provider value={state}>{children}</Scope.Provider>;
}

/** One part of the scope's words, as Translatable shows it. */
export function TranslatedPart({ kind, id }: { kind: TextKind; id: string }) {
  const state = use(Scope);
  const part = state?.parts.find((one) => one.kind === kind && one.id === id);
  if (!state || !part?.text.trim()) return null;
  const Tag = part.as ?? "p";
  const shown = state.view(part);
  return (
    <Tag className={part.className} lang={shown.inLang ? state.lang : undefined} dir="auto">
      {shown.text}
    </Tag>
  );
}

/** A memory's keywords (the scope's "memory.tags" part), each a small chip. */
export function TranslatedTags({ id, tags, className, chipClassName }: { id: string; tags: string[]; className: string; chipClassName: string }) {
  const state = use(Scope);
  const part = state?.parts.find((one) => one.kind === "memory.tags" && one.id === id);
  const shown = state && part ? state.view(part) : null;
  const list = shown?.inLang ? tagsFrom(shown.text) : tags.map((tag) => tag.trim()).filter(Boolean);
  if (list.length === 0) return null;
  return (
    <span className={className} lang={shown?.inLang ? state?.lang : undefined}>
      {list.map((tag) => (
        <span key={tag} dir="auto" className={chipClassName}>
          {tag}
        </span>
      ))}
    </span>
  );
}

/** The scope's "Translated from German · Show original" line, under the words it switches (a story's page). */
export function TranslateLine({ className }: { className: string }) {
  const state = use(Scope);
  if (!state) return null;
  return (
    <>
      {state.owned && <WholeButton state={state} className={className} />}
      {state.canSwitch && <SwitchLine state={state} className={className} />}
    </>
  );
}

/** The scope's language line, as a row of a details list: "Language — translated from German · Show original". */
export function TranslateRow({ label, className, labelClassName }: { label: string; className: string; labelClassName: string }) {
  const state = use(Scope);
  if (!state || !(state.canSwitch || state.owned)) return null;
  return (
    <div className={className}>
      <dt className={labelClassName}>{label}</dt>
      <dd className="space-y-1">
        {state.canSwitch && <SwitchLine state={state} className="" />}
        {state.owned && <WholeButton state={state} className="" />}
      </dd>
    </div>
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
