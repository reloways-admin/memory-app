"use client";

import { useState, useTransition } from "react";
import { newsOffByToken } from "@/app/news-actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/** "Stop getting the weekly email?" (or the admins' email) with one button (app/news/off/[token]/page.tsx). */
export function NewsOff({ lang, token, what = "news", done: initial }: { lang: Lang; token: string; what?: "news" | "alerts" | "replies" | "hearts"; done: boolean }) {
  const m = what === "news" ? MESSAGES[lang].news : { ...MESSAGES[lang].news, ...MESSAGES[lang][what] };
  const [done, setDone] = useState(initial);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  if (done) return <p className="mt-4 text-soft">{m.offDone}</p>;
  return (
    <div className="mt-4">
      <p className="text-soft">{m.offAsk}</p>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await newsOffByToken(token, what);
            if (result.ok) setDone(true);
            else setFailed(true);
          })
        }
        className="btn-primary mt-6 rounded-full px-6 py-3 font-medium disabled:opacity-50"
      >
        {m.offButton}
      </button>
      {failed && <p className="mt-3 text-sm text-red-600">{m.offBad}</p>}
    </div>
  );
}
