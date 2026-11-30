import Link from "next/link";
import { notFound } from "next/navigation";
import { ageIn, monthName } from "@/lib/dates";
import { monthBuckets, yearBuckets, yearOnlyMemories } from "@/lib/memories";
import { intParam, pageContext } from "@/lib/page";
import { CoverTile, MemoryTile } from "@/components/MemoryTile";
import { nameFor } from "@/lib/names";
import { MakeShowButton } from "@/components/shows/MakeShowButton";
import { loadCards } from "@/lib/memories";
import { and, eq, ne } from "drizzle-orm";
import { memories } from "@/lib/db/schema";
import { ChevronIcon } from "@/components/Icons";

export async function generateMetadata({ params }: PageProps<"/year/[year]">) {
  return { title: (await params).year };
}

/** One year: its months as big photo tiles, then what is known only by the year. */
export default async function YearPage({ params }: PageProps<"/year/[year]">) {
  const year = intParam((await params).year, 1800, 3000);
  if (year === null) notFound();
  const { db, settings, lang, t } = await pageContext();
  const [months, yearOnly, years, all] = await Promise.all([
    monthBuckets(db, year),
    yearOnlyMemories(db, year),
    yearBuckets(db),
    loadCards(db, and(eq(memories.year, year), ne(memories.kind, "video"))),
  ]);
  if (months.length === 0) notFound();
  const index = years.findIndex((bucket) => bucket.key === year);
  const prev = years[index - 1]?.key;
  const next = years[index + 1]?.key;
  const age = ageIn(year, settings.born);
  const dated = months.filter((month) => month.key > 0);
  const total = months.reduce((sum, month) => sum + month.count, 0);

  return (
    <div className="mx-auto max-w-6xl px-4 md:px-8">
      <nav className="flex items-center justify-between pt-5 text-sm font-medium text-soft">
        <Link href="/" className="inline-flex items-center gap-1 rounded-full py-1 hover:text-ink">
          <ChevronIcon dir="back" size={16} />
          {t.timeline.allYears}
        </Link>
        <div className="flex items-center gap-1">
          {prev && (
            <Link href={`/year/${prev}`} className="flex items-center gap-1 rounded-full bg-raised px-3 py-1 tabular-nums hover:text-ink">
              <ChevronIcon dir="back" size={14} />
              {prev}
            </Link>
          )}
          {next && (
            <Link href={`/year/${next}`} className="flex items-center gap-1 rounded-full bg-raised px-3 py-1 tabular-nums hover:text-ink">
              {next}
              <ChevronIcon size={14} />
            </Link>
          )}
        </div>
      </nav>

      <header className="rise pb-8 pt-8">
        <h1 className="font-display text-7xl leading-none tabular-nums md:text-9xl">{year}</h1>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-medium text-soft">
            {[age !== null ? `${nameFor(settings, lang)} · ${t.timeline.age(age)}` : "", t.count.memories(total)].filter(Boolean).join(" · ")}
          </p>
          {all.length > 0 && <MakeShowButton label={t.shows.fromHere} title={String(year)} memoryIds={all.map((card) => card.id)} />}
        </div>
      </header>

      {dated.length > 0 && (
        <section className="pb-6">
          <h2 className="sr-only">{t.timeline.months}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4">
            {dated.map((month) => (
              <CoverTile
                key={month.key}
                href={`/year/${year}/${month.key}`}
                thumbs={month.thumbs}
                title={monthName(month.key, lang)}
                lines={[t.count.memories(month.count)]}
              />
            ))}
          </div>
        </section>
      )}

      {yearOnly.length > 0 && (
        <section className="py-10">
          <h2 className="mb-5 text-xl font-semibold tracking-tight">{t.timeline.sometimeInYear(year)}</h2>
          <div className="masonry">
            {yearOnly.map((card) => (
              <MemoryTile key={card.id} card={card} lang={lang} showDate={card.approx} />
            ))}
          </div>
        </section>
      )}
      <div className="h-10" />
    </div>
  );
}
