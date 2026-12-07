import Link from "next/link";
import type { Db } from "@/lib/db/client";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { openAskOf } from "@/lib/years";

/**
 * On the home page (the selection's too) of someone asked which year photos are from (lib/years.ts):
 * the question waits at the top until they send their answers.
 */
export async function YearAskCard({ db, viewerId, lang }: { db: Db; viewerId: string; lang: Lang }) {
  const ask = await openAskOf(db, viewerId);
  if (!ask) return null;
  const y = MESSAGES[lang].years;
  return (
    <section className="mt-8 rounded-[24px] bg-glow-soft p-5 md:p-6" aria-labelledby="year-ask-title">
      {ask.askedByName && <p className="text-xs font-semibold uppercase tracking-wide text-soft">{y.from(ask.askedByName)}</p>}
      <h2 id="year-ask-title" className="mt-1 text-xl font-semibold md:text-2xl">
        {y.title}
      </h2>
      <p className="mt-1 text-soft">{y.cardText(ask.count)}</p>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Link href="/years" className="btn-primary rounded-full px-6 py-3 font-medium">
          {y.cardGo}
        </Link>
        <span className="text-sm text-soft">{y.cardNote}</span>
      </div>
    </section>
  );
}
