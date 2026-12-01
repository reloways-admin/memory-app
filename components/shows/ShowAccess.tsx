"use client";

import { useState, useTransition } from "react";
import { setShowAccess } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

type Visibility = "private" | "chosen" | "all";

/**
 * Who sees a slideshow, for its maker only: nobody else while it is being prepared, the members
 * they choose (who may also work on it), or everyone. Saved with its own button.
 */
export function ShowAccess({
  lang,
  showId,
  initial,
}: {
  lang: Lang;
  showId: string;
  initial: { visibility: Visibility; chosen: string[]; members: { id: string; name: string }[] };
}) {
  const a = MESSAGES[lang].shows.access;
  const [visibility, setVisibility] = useState<Visibility>(initial.visibility);
  const [chosen, setChosen] = useState<Set<string>>(new Set(initial.chosen));
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const help = visibility === "private" ? a.privateHelp : visibility === "chosen" ? a.chosenHelp : a.allHelp;

  return (
    <section className="rounded-[24px] bg-card p-5 ring-1 ring-line">
      <h2 className="text-lg font-semibold tracking-tight">{a.title}</h2>
      <div role="radiogroup" aria-label={a.title} className="mt-3 flex flex-wrap gap-2">
        {(["private", "chosen", "all"] as Visibility[]).map((key) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={visibility === key}
            onClick={() => {
              setVisibility(key);
              setSaved(false);
            }}
            className={`rounded-full px-4 py-2 text-sm font-medium ring-1 transition-colors ${
              visibility === key ? "bg-ink text-paper ring-ink" : "bg-card text-ink ring-line hover:ring-ink/40"
            }`}
          >
            {a[key]}
          </button>
        ))}
      </div>
      <p className="mt-2 text-sm text-soft">{help}</p>
      {visibility === "chosen" && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-medium">{a.choose}</p>
          {initial.members.length === 0 ? (
            <p className="text-sm text-soft">{a.none}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {initial.members.map((member) => {
                const on = chosen.has(member.id);
                return (
                  <button
                    key={member.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      const next = new Set(chosen);
                      if (on) next.delete(member.id);
                      else next.add(member.id);
                      setChosen(next);
                      setSaved(false);
                    }}
                    className={`rounded-full px-3 py-1.5 text-sm ${on ? "bg-ink text-paper" : "bg-raised text-ink ring-1 ring-line hover:ring-ink/40"}`}
                  >
                    <bdi>{member.name}</bdi>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const result = await setShowAccess({ id: showId, visibility, memberIds: [...chosen] });
              setSaved(result.ok);
            })
          }
          className="btn-primary rounded-full px-5 py-2 text-sm font-medium disabled:opacity-50"
        >
          {a.save}
        </button>
        {saved && <span className="text-sm text-soft">{a.saved}</span>}
      </div>
    </section>
  );
}
