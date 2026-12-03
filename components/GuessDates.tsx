"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { guessDateBatch, undatedToGuess } from "@/app/date-guess-actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/**
 * For admins, on "help date them": the AI looks at the photos without a date, a few at a time with
 * the progress shown, and leaves a year beside each one it can tell (app/date-guess-actions.ts).
 * Only suggestions: nothing is dated until someone takes them.
 */
export function GuessDates({ lang }: { lang: Lang }) {
  const t = MESSAGES[lang].know;
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setNote(null);
    const ids = await undatedToGuess().catch(() => [] as string[]);
    if (ids.length === 0) {
      setNote(t.guessNone);
      setBusy(false);
      return;
    }
    let guessed = 0;
    for (let start = 0; start < ids.length; start += 6) {
      setProgress(t.guessing(Math.min(start + 6, ids.length), ids.length));
      const result = await guessDateBatch(ids.slice(start, start + 6)).catch(() => ({ ok: false as const, error: "failed" }));
      if (result.ok) guessed += result.guessed;
    }
    setProgress(null);
    setNote(t.guessed(guessed));
    setBusy(false);
    router.refresh();
  };

  return (
    <section className="mt-6 rounded-[22px] bg-card p-5 ring-1 ring-line">
      <p className="max-w-2xl text-sm text-soft">{t.guessHelp}</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy} onClick={() => void run()} className="btn-primary rounded-full px-5 py-2.5 text-sm font-medium disabled:opacity-60">
          {t.guessAsk}
        </button>
        {progress && <span className="text-sm tabular-nums text-soft">{progress}</span>}
        {note && (
          <span role="status" className="text-sm text-soft">
            {note}
          </span>
        )}
      </div>
    </section>
  );
}
