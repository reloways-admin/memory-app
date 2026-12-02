"use client";

import { useState, useTransition } from "react";
import { setMyNews } from "@/app/news-actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/** My settings: the weekly email with what's new, for me (lib/news.ts). */
export function NewsToggle({ lang, on: initial }: { lang: Lang; on: boolean }) {
  const m = MESSAGES[lang].news;
  const [on, setOn] = useState(initial);
  const [pending, start] = useTransition();
  return (
    <section className="mt-10">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={on}
          disabled={pending}
          onChange={(event) => {
            const next = event.target.checked;
            setOn(next);
            start(async () => {
              if (!(await setMyNews(next)).ok) setOn(!next);
            });
          }}
          className="mt-1 h-4 w-4 shrink-0 accent-[var(--ink)]"
        />
        <span>
          <span className="block font-semibold">{m.mine}</span>
          <span className="block text-sm text-soft">{m.mineHelp}</span>
        </span>
      </label>
    </section>
  );
}
