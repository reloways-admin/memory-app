"use client";

import { useId, useState, useTransition, type ReactNode } from "react";
import { setMyAlerts, setMyHearts, setMyNews, setMyReplies } from "@/app/news-actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/**
 * One row in My settings → Emails, with a switch: the weekly email with what's new, for me
 * (lib/news.ts), the email when someone comments on what I added or answers me (lib/reply-send.ts),
 * the daily email with the hearts (lib/heart-send.ts), or, for an admin, the
 * email when something new comes in (lib/alerts.ts).
 * `note` goes under the help, for what the switch alone doesn't say.
 */
export function NewsToggle({ lang, on: initial, what = "news", note }: { lang: Lang; on: boolean; what?: "news" | "alerts" | "replies" | "hearts"; note?: ReactNode }) {
  const m = MESSAGES[lang][what];
  const save = what === "alerts" ? setMyAlerts : what === "replies" ? setMyReplies : what === "hearts" ? setMyHearts : setMyNews;
  const [on, setOn] = useState(initial);
  const [pending, start] = useTransition();
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4 py-4">
      <div>
        <p id={`${id}-title`} className="font-semibold">
          {m.mine}
        </p>
        <p id={`${id}-help`} className="mt-0.5 text-sm text-soft">
          {m.mineHelp}
        </p>
        {note}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-help`}
        disabled={pending}
        onClick={() => {
          const next = !on;
          setOn(next);
          start(async () => {
            if (!(await save(next)).ok) setOn(!next);
          });
        }}
        className={`relative mt-0.5 h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 ${on ? "bg-emerald-600" : "bg-line"}`}
      >
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "start-6" : "start-1"}`} />
      </button>
    </div>
  );
}
