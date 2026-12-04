"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { sendNewsTest, setNewsOn } from "@/app/news-actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/**
 * Manage, about the place: the weekly email with what's new (lib/news.ts). Off until an admin turns
 * it on; what it needs to go out by itself (email, Vercel's schedule secret); how many would get it,
 * this week so far, when it last went; and this week's sent to the admin alone, to see it first.
 */
export function NewsSettings({
  lang,
  who,
  on,
  readers,
  week,
  more,
  last,
  scheduled,
  mail,
}: {
  lang: Lang;
  who: string;
  on: boolean;
  readers: number;
  week: number;
  /** Notes on the wall, comments and hearts this week: the email goes out for them too. */
  more: number;
  last: string | null;
  scheduled: boolean;
  mail: boolean;
}) {
  const m = MESSAGES[lang].news;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  return (
    <section className="mt-10 rounded-[24px] bg-card p-5 ring-1 ring-line md:p-6">
      <h2 className="text-lg font-semibold tracking-tight">{m.title}</h2>
      <p className="mt-1 max-w-xl text-sm text-soft">{m.help(who)}</p>
      <p className={`mt-4 font-medium ${on ? "" : "text-soft"}`}>{on ? m.isOn : m.isOff}</p>
      <ul className="mt-2 space-y-1 text-sm text-soft">
        <li>{m.readers(readers)}</li>
        <li>{m.week(week, more)}</li>
        {last && <li>{m.last(last)}</li>}
        {!mail && <li className="text-red-600">{m.noMail}</li>}
        {!scheduled && <li className="text-red-600">{m.noSchedule}</li>}
      </ul>
      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              await setNewsOn(!on);
              router.refresh();
            })
          }
          className={`rounded-full px-5 py-2.5 text-sm font-medium disabled:opacity-50 ${on ? "bg-card ring-1 ring-line hover:ring-ink/30" : "btn-primary"}`}
        >
          {on ? m.turnOff : m.turnOn}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const result = await sendNewsTest();
              setNote(result.ok ? m.testSent : result.reason === "nothing" ? m.testNothing : result.reason === "no_email" ? m.testNoEmail : m.testFailed);
            })
          }
          className="rounded-full bg-card px-5 py-2.5 text-sm font-medium ring-1 ring-line hover:ring-ink/30 disabled:opacity-50"
        >
          {m.test}
        </button>
      </div>
      {note && (
        <p role="status" className="mt-3 text-sm">
          {note}
        </p>
      )}
    </section>
  );
}
