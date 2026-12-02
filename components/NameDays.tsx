"use client";

import { useState, useTransition } from "react";
import { nameEvent } from "@/app/actions";
import { applyEvents } from "@/app/connect-actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/**
 * "What was it?" under a group of days: any member may give it a name (as on the timeline), or,
 * for an event a chat told about, take the name the chat suggested.
 */
export function NameDays({ lang, day, suggestion, initial }: { lang: Lang; day: string; suggestion?: { id: string; name: string }; initial?: string }) {
  const c = MESSAGES[lang].connect;
  const [name, setName] = useState(suggestion?.name ?? initial ?? "");
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  if (done) return <p className="mt-3 text-sm font-semibold">{c.saved}</p>;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim()) return;
        start(async () => {
          const result = suggestion ? await applyEvents([suggestion.id], { [suggestion.id]: name.trim() }) : await nameEvent(day, name.trim());
          if (result.ok) setDone(true);
        });
      }}
      className="mt-3 flex flex-wrap gap-2"
    >
      <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder={c.namePlaceholder} aria-label={c.namePlaceholder} className="field min-w-0 flex-1" />
      <button type="submit" disabled={pending || !name.trim()} className="btn-primary rounded-full px-5 py-2.5 font-medium disabled:opacity-50">
        {c.save}
      </button>
    </form>
  );
}
