"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { markActivitySeen } from "@/app/activity-actions";
import type { ActivityKind } from "@/lib/activity";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { Avatar } from "../Avatar";
import { AskIcon, CheckIcon, InboxIcon, UserIcon } from "../Icons";
import { LOCALE, useOnClient, useToday } from "./When";

export type FeedEntry = {
  key: string;
  kind: ActivityKind;
  /** ISO time: shown and grouped by day in this device's own time. */
  at: string;
  who: { name: string; face: string | null } | null;
  count: number;
  title: string | null;
  thumbs: string[];
  href: string;
  years?: { from: number; to: number } | null;
  where?: "personal" | "everyone" | "selection" | null;
  changed?: number;
  joined?: boolean;
};

/**
 * "Updates" (app/activity): what others did, and what this admin did, by day, newest first. What came
 * after the admin last looked has a dot; opening the page counts as looking (the bell clears), while
 * the dots stay until they leave.
 */
export function ActivityFeed({ lang, news, mine, seenAt }: { lang: Lang; news: FeedEntry[]; mine: FeedEntry[]; seenAt: string | null }) {
  const t = MESSAGES[lang];
  const a = t.activity;
  // The time they last looked, as it was when the page opened (marking it seen changes it on the server).
  const [before] = useState(() => (seenAt ? Date.parse(seenAt) : 0));
  const marked = useRef(false);
  useEffect(() => {
    if (marked.current) return;
    marked.current = true;
    void markActivitySeen().catch(() => {});
  }, []);
  const fresh = news.filter((entry) => Date.parse(entry.at) > before).length;
  return (
    <div className="mt-8 grid gap-8 md:grid-cols-2 md:gap-6">
      <section aria-labelledby="activity-news">
        <h2 id="activity-news" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          {a.news}
          {fresh > 0 && <span className="rounded-full bg-glow-soft px-2.5 py-0.5 text-xs font-semibold text-ink">{a.newCount(fresh)}</span>}
        </h2>
        <Days lang={lang} entries={news} before={before} empty={a.emptyNews} />
      </section>
      <section aria-labelledby="activity-mine">
        <h2 id="activity-mine" className="text-lg font-semibold tracking-tight">
          {a.mine}
        </h2>
        <Days lang={lang} entries={mine} before={Number.POSITIVE_INFINITY} empty={a.emptyMine} />
      </section>
    </div>
  );
}

/** The entries under a heading for each day: today, yesterday, then the date. */
function Days({ lang, entries, before, empty }: { lang: Lang; entries: FeedEntry[]; before: number; empty: string }) {
  const a = MESSAGES[lang].activity;
  // Days are this device's days: known only in the browser (the server's clock may be elsewhere).
  const today = useToday();
  if (entries.length === 0) return <p className="mt-3 text-sm text-soft">{empty}</p>;
  const dayKey = (iso: string) => (today === null ? iso.slice(0, 10) : new Date(iso).toLocaleDateString("en-CA"));
  const label = (iso: string) => {
    if (today !== null) {
      const noon = new Date(`${today}T12:00:00`);
      const yesterday = new Date(noon.getTime() - 86_400_000).toLocaleDateString("en-CA");
      if (dayKey(iso) === today) return a.today;
      if (dayKey(iso) === yesterday) return a.yesterday;
    }
    return new Date(iso).toLocaleDateString(LOCALE[lang], { weekday: "long", day: "numeric", month: "long" });
  };
  const groups: { day: string; label: string; rows: FeedEntry[] }[] = [];
  for (const entry of entries) {
    const day = dayKey(entry.at);
    const last = groups[groups.length - 1];
    if (last?.day === day) last.rows.push(entry);
    else groups.push({ day, label: label(entry.at), rows: [entry] });
  }
  return (
    <div className="mt-2">
      {groups.map((group) => (
        <div key={group.day}>
          <h3 className="mb-1.5 mt-4 text-xs font-semibold text-faint">{group.label}</h3>
          <ul className="space-y-1.5">
            {group.rows.map((entry) => (
              <li key={entry.key}>
                <Row lang={lang} entry={entry} fresh={Date.parse(entry.at) > before} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Row({ lang, entry, fresh }: { lang: Lang; entry: FeedEntry; fresh: boolean }) {
  const a = MESSAGES[lang].activity;
  const time = useOnClient() ? new Date(entry.at).toLocaleTimeString(LOCALE[lang], { hour: "2-digit", minute: "2-digit" }) : "";
  const yearsText = entry.years ? (entry.years.from === entry.years.to ? `${entry.years.from}` : `${entry.years.from}–${entry.years.to}`) : null;
  const what = (() => {
    switch (entry.kind) {
      case "added":
        return { text: a.added(entry.count), more: null, years: yearsText, link: a.see };
      case "comment":
        return { text: a.comment(entry.title), more: null, link: a.open };
      case "heart":
        return { text: a.heart(entry.count, entry.title), more: null, link: a.open };
      case "commentHeart":
        return { text: a.commentHeart(entry.title), more: null, link: a.open };
      case "note":
        return { text: a.note, more: entry.title ? `«${entry.title}…»` : null, link: a.toWall };
      case "noteComment":
        return { text: a.noteComment(entry.title), more: null, link: a.toWall };
      case "noteHeart":
        return { text: a.noteHeart(entry.count, entry.title), more: null, link: a.toWall };
      case "noteCommentHeart":
        return { text: a.noteCommentHeart(entry.title), more: null, link: a.toWall };
      case "answers":
        return { text: a.answers(entry.count, entry.changed ?? 0), more: null, link: a.toAnswers };
      case "request":
        return { text: a.request, more: null, link: a.toRequests };
      case "firstVisit":
        return { text: a.firstVisit, more: null, link: null };
      case "approved":
        return { text: a.approved(entry.count), more: entry.where ? a.where[entry.where] : null, years: yearsText, link: a.see };
      case "uploaded":
        return { text: a.uploaded(entry.count), more: a.waitingNote, link: a.toReview };
      case "invited":
        return { text: a.invited(entry.who?.name ?? ""), more: entry.joined ? a.joined : a.notYet, link: null };
      case "asked":
        return { text: a.asked(entry.title ?? "", entry.count), more: null, link: a.toAnswers };
    }
  })();
  const mine = entry.kind === "approved" || entry.kind === "uploaded" || entry.kind === "invited" || entry.kind === "asked";
  const Icon = entry.kind === "approved" ? CheckIcon : entry.kind === "uploaded" ? InboxIcon : entry.kind === "invited" ? UserIcon : AskIcon;
  return (
    <Link href={entry.href} className="flex items-center gap-3 rounded-[16px] bg-card px-3 py-2.5 ring-1 ring-line transition-colors hover:ring-ink/25">
      {!mine && <span className={`h-2 w-2 shrink-0 rounded-full ${fresh ? "bg-glow" : "bg-transparent"}`} aria-hidden="true" />}
      {mine ? (
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-glow-soft text-ink">
          <Icon size={16} />
        </span>
      ) : (
        <Avatar name={entry.who?.name ?? null} src={entry.who?.face ?? null} size={32} />
      )}
      <span className="min-w-0 flex-1 text-[14.5px] leading-snug">
        {!mine && entry.who && (
          <>
            <bdi className="font-semibold">{entry.who.name}</bdi>
            {": "}
          </>
        )}
        <bdi>{what.text}</bdi>
        {what.more && <span className="text-soft"> · <bdi>{what.more}</bdi></span>}
        {"years" in what && what.years && (
          <span className="text-soft">
            {" · "}
            <bdi dir="ltr" className="whitespace-nowrap tabular-nums">
              {what.years}
            </bdi>
          </span>
        )}
        {fresh && <span className="sr-only"> ({a.newCount(1)})</span>}
      </span>
      {entry.thumbs.length > 0 && (
        <span className="hidden shrink-0 gap-1 sm:flex" aria-hidden="true">
          {entry.thumbs.map((src) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={src} alt="" loading="lazy" className="h-8 w-8 rounded-md object-cover" />
          ))}
        </span>
      )}
      {what.link && <span className="hidden shrink-0 text-[13px] font-semibold text-glow sm:inline">{what.link}</span>}
      <span className="w-11 shrink-0 text-end text-xs tabular-nums text-faint">{time}</span>
    </Link>
  );
}
