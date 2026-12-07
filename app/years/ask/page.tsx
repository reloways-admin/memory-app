import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, isNull } from "drizzle-orm";
import { isAdmin } from "@/lib/auth";
import { members } from "@/lib/db/schema";
import { isLang } from "@/lib/i18n/messages";
import { localMemberName } from "@/lib/local-names";
import { pageContext } from "@/lib/page";
import { askCounts, hasAsks } from "@/lib/years";
import { TitleRow } from "@/components/BackButton";
import { YearAskForm } from "@/components/years/YearAskForm";
import type { Lang } from "@/lib/dates";

export async function generateMetadata() {
  const { t } = await pageContext();
  return { title: t.years.askTitle };
}

/** Admins ask people in the family which year the photos of printed photos are from (lib/years.ts). */
export default async function AskYearsPage() {
  const { db, viewer, lang, t, settings } = await pageContext();
  if (!isAdmin(viewer)) notFound();
  const y = t.years;
  const [counts, rows, any] = await Promise.all([
    askCounts(db),
    db
      .select({ id: members.id, name: localMemberName(), lang: members.lang, seenLang: members.seenLang })
      .from(members)
      .where(isNull(members.revokedAt))
      .orderBy(asc(members.createdAt)),
    hasAsks(db),
  ]);
  const fallback: Lang = isLang(settings.defaultLang) ? settings.defaultLang : "en";
  // Myself last: asking oneself is for trying it out.
  const people = rows
    .map((row) => ({ id: row.id, name: row.name, lang: isLang(row.lang) ? row.lang : isLang(row.seenLang) ? row.seenLang : fallback, me: row.id === viewer.id }))
    .sort((a, b) => Number(a.me) - Number(b.me));
  return (
    <div className="mx-auto max-w-2xl px-4 py-8 md:px-8">
      <TitleRow title={y.askTitle} back={{ href: "/inbox", label: t.common.back }} />
      <p className="mt-3 max-w-prose text-soft">{y.askIntro}</p>
      {any && (
        <Link href="/years/answers" className="mt-4 inline-flex rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/30">
          {y.answersTitle}
        </Link>
      )}
      {counts.all === 0 ? <p className="mt-8 rounded-[18px] bg-card p-5 text-soft ring-1 ring-line">{y.askNone}</p> : <YearAskForm lang={lang} counts={counts} people={people} />}
    </div>
  );
}
