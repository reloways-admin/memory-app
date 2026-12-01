"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { saveMyRelation, skipMyRelation } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import type { MyCard } from "@/lib/my-card";
import { RelationPicker } from "./RelationPicker";

/**
 * "How do you know …?": each member says it themselves, in a few words or with one tap on a
 * suggestion, and appears on the People page with it. On the home page once, at the first visit
 * ("welcome"); in My settings anytime ("settings"). Someone others already added can pick their
 * card ("this is me") instead of getting a second one.
 */
export function MyRelation({ lang, who, card, variant }: { lang: Lang; who: string; card: MyCard; variant: "welcome" | "settings" }) {
  const t = MESSAGES[lang];
  const c = t.card;
  const [relation, setRelation] = useState(card.person?.relation ?? "");
  const [claim, setClaim] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [pending, start] = useTransition();
  if (hidden) return null;

  const welcome = variant === "welcome";
  const cardId = savedId ?? card.person?.id ?? null;
  const done = savedId !== null;

  return (
    <section className={welcome ? "rise mt-8 rounded-[24px] bg-card p-6 shadow-[var(--shadow)] ring-1 ring-line md:p-8" : "mt-10"}>
      <h2 dir="auto" className={welcome ? "text-2xl font-semibold tracking-tight" : "text-lg font-semibold"}>
        {welcome ? c.title(who) : c.settingsTitle(who)}
      </h2>
      <p className="mt-1 max-w-xl text-sm text-soft">{welcome ? c.help : c.settingsHelp}</p>

      {done && welcome ? (
        <p className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 font-medium">
          {c.saved}
          <Link href={`/people/${savedId}`} className="text-sm text-soft underline underline-offset-2 hover:text-ink">
            {c.myCard}
          </Link>
        </p>
      ) : (
        <>
          {card.candidates.length > 0 && (
            <div className="mt-5">
              <p className="text-sm font-medium">{c.isThisYou}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {card.candidates.map((candidate) => (
                  <button
                    key={candidate.id}
                    type="button"
                    aria-pressed={claim === candidate.id}
                    onClick={() => {
                      const on = claim !== candidate.id;
                      setClaim(on ? candidate.id : null);
                      if (on && !relation.trim()) setRelation(candidate.relation ?? "");
                    }}
                    className={`rounded-full px-4 py-2 text-sm ring-1 transition-colors ${
                      claim === candidate.id ? "bg-ink text-paper ring-ink" : "bg-card ring-line hover:ring-ink/40"
                    }`}
                  >
                    <bdi className="font-medium">{candidate.name}</bdi>
                    {candidate.relation && <bdi className={claim === candidate.id ? "opacity-70" : "text-soft"}> · {candidate.relation}</bdi>}
                  </button>
                ))}
              </div>
            </div>
          )}

          <form
            onSubmit={(event) => {
              event.preventDefault();
              setFailed(false);
              start(async () => {
                const result = await saveMyRelation({ relation, claim: claim ?? undefined });
                if (result.ok) setSavedId(result.personId);
                else setFailed(true);
              });
            }}
            className="mt-5"
          >
            <RelationPicker lang={lang} value={relation} onChange={setRelation} label={welcome ? c.title(who) : c.settingsTitle(who)} />
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <button
                type="submit"
                disabled={pending || (!relation.trim() && !claim)}
                className="btn-primary rounded-full px-6 py-2.5 text-base font-medium disabled:opacity-50"
              >
                {pending ? t.common.saving : t.common.save}
              </button>
              {welcome && (
                <button
                  type="button"
                  onClick={() => {
                    setHidden(true);
                    void skipMyRelation();
                  }}
                  className="text-soft hover:text-ink"
                >
                  {c.later}
                </button>
              )}
              {!welcome && done && <span className="text-soft">{t.common.saved}</span>}
              {!welcome && cardId && (
                <Link href={`/people/${cardId}`} className="text-soft underline underline-offset-2 hover:text-ink">
                  {c.myCard}
                </Link>
              )}
              {failed && <span className="text-red-600">{c.failed}</span>}
            </div>
          </form>
        </>
      )}
    </section>
  );
}
