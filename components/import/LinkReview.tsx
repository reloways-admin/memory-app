"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { applyLinks, dismissLinks } from "@/app/link-actions";
import { formatDate, parseDate, type Lang, type Precision } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { CheckIcon } from "../Icons";

export type LinkItem = {
  id: string;
  thumb: string | null;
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
};

/**
 * What chats tell about photos that are already here: for each, what it has now beside what the
 * chat suggests (a date, "sent that day" or read in the messages, its words, a place). Applying
 * fills only what is missing; "Not this" drops the suggestion.
 */
export function LinkReview({ lang, items: initial }: { lang: Lang; items: LinkItem[] }) {
  const t = MESSAGES[lang];
  const l = t.links;
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [pending, start] = useTransition();
  if (items.length === 0) return null;
  const app = (value: string) => (value === "whatsapp" ? "WhatsApp" : value === "telegram" ? "Telegram" : value);
  const day = (iso: string) => new Intl.DateTimeFormat(lang, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));

  function act(ids: string[], apply: boolean) {
    start(async () => {
      const result = apply ? await applyLinks(ids) : await dismissLinks(ids);
      if (result.ok) {
        setItems((list) => list.filter((item) => !ids.includes(item.id)));
        router.refresh();
      }
    });
  }

  return (
    <section aria-labelledby="link-review" className="mt-8 rounded-[24px] bg-card p-5 ring-1 ring-line sm:p-6">
      <h2 id="link-review" className="text-xl font-semibold">
        {l.reviewTitle}
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-soft">{l.reviewIntro}</p>
      <ul className="mt-5 divide-y divide-line">
        {items.map((item) => {
          const nowDate = item.now.precision === "none" ? l.noDate : formatDate(item.now, lang);
          const suggested = item.date ? formatDate(parseDate(item.date, item.approx), lang) : null;
          return (
            <li key={item.id} className="flex flex-wrap items-start gap-4 py-4">
              {item.thumb && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.thumb} alt="" className="h-24 w-24 shrink-0 rounded-[14px] object-cover" />
              )}
              <div className="min-w-0 flex-1 space-y-1.5 text-[15px]">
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
                {item.words && (
                  <p dir="auto" className="words">
                    „{item.words}“
                  </p>
                )}
                {item.place && <p className="text-sm">📍 <bdi>{item.place}</bdi></p>}
                {item.why && <p className="text-sm text-soft italic">{item.why}</p>}
                <p className="text-xs text-faint">
                  <bdi>{[app(item.chatApp), item.chatName, item.sender ? t.voiceReview.sentBy(item.sender) : null, item.sentAt ? day(item.sentAt) : null].filter(Boolean).join(" · ")}</bdi>
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <button type="button" onClick={() => act([item.id], false)} disabled={pending} className="rounded-full bg-raised px-4 py-2 text-sm font-medium text-soft hover:text-ink disabled:opacity-50">
                  {l.dismiss}
                </button>
                <button type="button" onClick={() => act([item.id], true)} disabled={pending} className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink/85 disabled:opacity-50">
                  <CheckIcon size={16} />
                  {l.apply}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {items.length > 1 && (
        <button type="button" onClick={() => act(items.map((item) => item.id), true)} disabled={pending} className="btn-primary mt-5 rounded-full px-6 py-3 font-medium disabled:opacity-50">
          {l.applyAll(items.length)}
        </button>
      )}
    </section>
  );
}
