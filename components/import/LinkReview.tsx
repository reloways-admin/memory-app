"use client";

import { GoesTo } from "./GoesTo";
import { useState } from "react";
import { useBusy } from "./use-busy";
import { applyLinks, dismissLinks, dropLinkPlace, dropLinkWords } from "@/app/link-actions";
import { formatDate, parseDate, type Lang, type Precision } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { CheckIcon } from "../Icons";
import { Near } from "@/components/Near";
import { useReviewTranslation, Wants } from "./ReviewTranslation";
import { PanelMedia, SidePanel } from "./SidePanel";

export type LinkItem = {
  id: string;
  thumb: string | null;
  /** The photo large, its video if it is one, a Live Photo's seconds: shown in the side panel. */
  full: string | null;
  video: string | null;
  clip: string | null;
  /** What the photo has now. */
  now: { precision: Precision; approx: boolean; year: number | null; month: number | null; day: number | null; words: string; hasPlace: boolean };
  date: string | null;
  approx: boolean;
  dateBasis: string | null;
  words: string | null;
  place: string | null;
  why: string | null;
  sentAt: string | null;
  sender: string | null;
  chatApp: string;
  chatName: string | null;
  /** The photo is seen by the whole family now (in the selection, or the selection is off): what is added shows to everyone. */
  shared: boolean;
};

/**
 * What chats tell about photos that are already here: for each, what it has now beside what the
 * chat suggests (a date, "sent that day" or read in the messages, its words, a place). Applying
 * fills only what is missing; "Not this" drops the suggestion.
 */
export function LinkReview({ lang, items: initial, goes, selection = false }: { lang: Lang; items: LinkItem[]; goes?: string; selection?: boolean }) {
  const tr = useReviewTranslation();
  const t = MESSAGES[lang];
  const l = t.links;
  const [items, setItems] = useState(initial);
  const { busy, run } = useBusy();
  // The link shown in the side panel, the photo large beside the list (components/import/SidePanel.tsx).
  const [openId, setOpenId] = useState<string | null>(null);
  // Those whose "Apply" or "Not this" didn't go through: said under their buttons, never silently.
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  if (items.length === 0) return null;
  const app = (value: string) => (value === "whatsapp" ? "WhatsApp" : value === "telegram" ? "Telegram" : value);
  const day = (iso: string) => new Intl.DateTimeFormat(lang, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));

  function act(ids: string[], apply: boolean) {
    run(ids, async () => {
      const result = await (apply ? applyLinks(ids) : dismissLinks(ids)).catch(() => ({ ok: false as const }));
      if (result.ok) {
        setItems((list) => list.filter((item) => !ids.includes(item.id)));
        setFailed((before) => new Set([...before].filter((id) => !ids.includes(id))));
      } else setFailed((before) => new Set([...before, ...ids]));
    });
  }

  const details = (item: LinkItem) => {
    const nowDate = item.now.precision === "none" ? l.noDate : formatDate(item.now, lang);
    const suggested = item.date ? formatDate(parseDate(item.date, item.approx), lang) : null;
    return (
      <div className="min-w-0 flex-1 basis-52 space-y-1.5 text-[15px]">
        <p className="text-xs text-soft">
          {l.now}: {nowDate}
          {item.now.words ? ` · „${item.now.words.slice(0, 60)}“` : ""}
        </p>
        {suggested && (
          <p>
            <span className="font-semibold">{suggested}</span>{" "}
            <span className="text-sm text-soft">· {item.dateBasis === "chat" ? l.fromChat : item.sentAt ? l.sent(day(item.sentAt)) : ""}</span>
          </p>
        )}
        <Wants refs={[{ kind: "link.words", id: item.id, text: item.words }, { kind: "link.why", id: item.id, text: item.why }]} />
        {item.shared && (
          <p className="inline-flex rounded-full bg-glow-soft px-2.5 py-1 text-xs font-medium text-ink">{selection ? t.goes.inSelection : t.goes.everyoneSees}</p>
        )}
        {item.words && (
          <p className="flex flex-wrap items-baseline gap-x-3">
            <span dir="auto" className="words">
              „{tr.text("link.words", item.id, item.words)}“
            </span>
            {/* The words stay in the chat; "Apply" then takes only the date and the place. */}
            <button type="button" onClick={() => withoutWords(item.id)} disabled={busy.has(item.id)} className="text-xs text-soft underline underline-offset-2 hover:text-ink disabled:opacity-50">
              {t.goes.withoutWords}
            </button>
          </p>
        )}
        {item.place && (
          <p className="flex flex-wrap items-baseline gap-x-3 text-sm">
            <span>
              📍 <bdi>{item.place}</bdi>
            </span>
            {/* The chat named a place they planned or talked about: "Apply" then takes only the date and words. */}
            <button type="button" onClick={() => withoutPlace(item.id)} disabled={busy.has(item.id)} className="text-xs text-soft underline underline-offset-2 hover:text-ink disabled:opacity-50">
              {l.withoutPlace}
            </button>
          </p>
        )}
        {item.why && (
          <p dir="auto" className="text-sm text-soft italic">
            {tr.text("link.why", item.id, item.why)}
          </p>
        )}
        <p className="text-xs text-faint">
          <bdi>{[app(item.chatApp), item.chatName, item.sender ? t.voiceReview.sentBy(item.sender) : null, item.sentAt ? day(item.sentAt) : null].filter(Boolean).join(" · ")}</bdi>
        </p>
      </div>
    );
  };
  function withoutWords(id: string) {
    run([id], async () => {
      const result = await dropLinkWords(id).catch(() => ({ ok: false }));
      if (result.ok) setItems((list) => list.map((item) => (item.id === id ? { ...item, words: null } : item)));
      else setFailed((before) => new Set([...before, id]));
    });
  }
  function withoutPlace(id: string) {
    run([id], async () => {
      const result = await dropLinkPlace(id).catch(() => ({ ok: false }));
      if (result.ok) setItems((list) => list.map((item) => (item.id === id ? { ...item, place: null } : item)));
      else setFailed((before) => new Set([...before, id]));
    });
  }
  // "Not this" and "Apply"; in the panel the next one comes right after.
  const choices = (item: LinkItem, after?: () => void) => (
    <div className="flex shrink-0 flex-wrap gap-2">
      <button
        type="button"
        onClick={() => {
          act([item.id], false);
          after?.();
        }}
        disabled={busy.has(item.id)}
        className="rounded-full bg-raised px-4 py-2 text-sm font-medium text-soft hover:text-ink disabled:opacity-50"
      >
        {l.dismiss}
      </button>
      <button
        type="button"
        onClick={() => {
          act([item.id], true);
          after?.();
        }}
        disabled={busy.has(item.id)}
        className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink/85 disabled:opacity-50"
      >
        <CheckIcon size={16} />
        {l.apply}
      </button>
      {failed.has(item.id) && <p className="basis-full text-xs text-red-600">{t.common.error}</p>}
    </div>
  );
  const open = openId ? items.findIndex((item) => item.id === openId) : -1;
  // Opens one in the panel, the list following along so its place stays in view.
  const show = (index: number) => {
    const item = items[index];
    if (!item) return;
    setOpenId(item.id);
    document.querySelector(`[data-link="${CSS.escape(item.id)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  return (
    <section aria-labelledby="link-review" className="mt-8 rounded-[24px] bg-card p-5 ring-1 ring-line sm:p-6">
      <h2 id="link-review" className="text-xl font-semibold">
        {l.reviewTitle}
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-soft">{l.reviewIntro}</p>
      {goes && <GoesTo text={goes} />}
      {/* Drawn as they come near the screen (components/Near.tsx); a line between them, not above the first. */}
      <ul className="mt-5 [&>:first-child>:first-child]:border-t-0">
        <Near
          items={items}
          keyOf={(item) => item.id}
          first={8}
          ghost={(item) => <li aria-hidden="true" data-link={item.id} className="h-[316px] border-t border-line sm:h-[145px]" />}
          render={(item) => (
            <li key={item.id} data-link={item.id} className={`-mx-2 flex flex-wrap items-start gap-4 rounded-[16px] border-t border-line px-2 py-4 ${openId === item.id ? "bg-raised" : ""}`}>
              {item.thumb && (
                <button type="button" onClick={() => show(items.indexOf(item))} aria-label={t.import.viewLarge} className="relative shrink-0 cursor-zoom-in rounded-[14px] focus-visible:ring-2 focus-visible:ring-glow">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.thumb} alt="" className="h-24 w-24 rounded-[14px] object-cover" />
                  {item.video && <span className="absolute bottom-1.5 start-1.5 rounded-full bg-black/55 px-1.5 text-[10px] font-semibold text-white">▶</span>}
                </button>
              )}
              {details(item)}
              {choices(item)}
            </li>
          )}
        />
      </ul>
      {items.length > 1 && (
        <button type="button" onClick={() => act(items.map((item) => item.id), true)} disabled={busy.size > 0} className="btn-primary mt-5 rounded-full px-6 py-3 font-medium disabled:opacity-50">
          {l.applyAll(items.length)}
        </button>
      )}
      {open >= 0 && (
        <SidePanel
          label={l.panel}
          counter={l.of(open + 1, items.length)}
          onClose={() => setOpenId(null)}
          onPrev={open > 0 ? () => show(open - 1) : null}
          onNext={open < items.length - 1 ? () => show(open + 1) : null}
          labels={{ close: t.common.close, previous: l.previous, next: l.next }}
        >
          <PanelMedia full={items[open].full} video={items[open].video} clip={items[open].clip} liveLabel={t.memory.playLive} />
          <div className="flex flex-col gap-4 p-4 sm:p-5">
            {details(items[open])}
            {choices(items[open], () => {
              const next = items[open + 1] ?? items[open - 1] ?? null;
              setOpenId(next?.id ?? null);
            })}
          </div>
        </SidePanel>
      )}
    </section>
  );
}
