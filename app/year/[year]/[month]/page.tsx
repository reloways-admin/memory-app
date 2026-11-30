import Link from "next/link";
import { notFound } from "next/navigation";
import { monthName, weekdayName } from "@/lib/dates";
import { monthBuckets, monthMemories, type MemoryCard } from "@/lib/memories";
import { intParam, maybeTranslated, pageContext } from "@/lib/page";
import { aiEnabled } from "@/lib/ai";
import { cardRefs } from "@/lib/translate";
import { PageTranslate } from "@/components/Translate";
import { MakeShowButton } from "@/components/shows/MakeShowButton";
import { MemoryTile } from "@/components/MemoryTile";
import { ChevronIcon } from "@/components/Icons";

export async function generateMetadata({ params }: PageProps<"/year/[year]/[month]">) {
  const { year, month } = await params;
  return { title: `${month}/${year}` };
}

/** One month: its days, each with a header that stays while its photos scroll by. */
export default async function MonthPage({ params, searchParams }: PageProps<"/year/[year]/[month]">) {
  const raw = await params;
  const translated = (await searchParams).tr === "1";
  const year = intParam(raw.year, 1800, 3000);
  const month = intParam(raw.month, 1, 12);
  if (year === null || month === null) notFound();
  const { db, lang, t } = await pageContext();
  const [original, months] = await Promise.all([monthMemories(db, year, month), monthBuckets(db, year)]);
  if (original.length === 0) notFound();
  const cards = await maybeTranslated(db, original, lang, translated);

  const dated = months.filter((bucket) => bucket.key > 0).map((bucket) => bucket.key);
  const index = dated.indexOf(month);
  const prev = dated[index - 1];
  const next = dated[index + 1];
  const name = monthName(month, lang);

  // Days in order; the memories known only by the month come first, as "sometime in…".
  const groups: { day: number | null; cards: MemoryCard[] }[] = [];
  for (const card of cards) {
    const last = groups[groups.length - 1];
    if (last && last.day === card.day) last.cards.push(card);
    else groups.push({ day: card.day, cards: [card] });
  }

  return (
    <div className="mx-auto max-w-6xl px-4 md:px-8">
      <nav className="flex items-center justify-between pt-5 text-sm font-medium text-soft">
        <Link href={`/year/${year}`} className="inline-flex items-center gap-1 py-1 tabular-nums hover:text-ink">
          <ChevronIcon dir="back" size={16} />
          {year}
        </Link>
        <div className="flex items-center gap-1">
          {prev && (
            <Link href={`/year/${year}/${prev}`} className="flex items-center gap-1 rounded-full bg-raised px-3 py-1 hover:text-ink">
              <ChevronIcon dir="back" size={14} />
              {monthName(prev, lang, "short")}
            </Link>
          )}
          {next && (
            <Link href={`/year/${year}/${next}`} className="flex items-center gap-1 rounded-full bg-raised px-3 py-1 hover:text-ink">
              {monthName(next, lang, "short")}
              <ChevronIcon size={14} />
            </Link>
          )}
        </div>
      </nav>

      <header className="rise pb-6 pt-8">
        <p className="text-sm font-semibold tabular-nums text-soft">{year}</p>
        <h1 className="font-display text-6xl leading-none md:text-8xl">{name}</h1>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-medium text-soft">{t.count.memories(cards.length)}</p>
          <span className="flex flex-wrap gap-2">
            <MakeShowButton
              label={t.shows.fromHere}
              title={`${name} ${year}`}
              memoryIds={original.filter((card) => card.kind !== "video").map((card) => card.id)}
            />
            {aiEnabled() && <PageTranslate lang={lang} refs={cardRefs(original)} active={translated} />}
          </span>
        </div>
      </header>

      <div className="space-y-6 pb-16">
        {groups.map((group) => (
          <section key={group.day ?? "month"}>
            <h2 className="glass sticky top-14 z-10 -mx-4 mb-4 flex items-baseline gap-2.5 px-4 py-3 md:-mx-8 md:px-8">
              {group.day ? (
                <>
                  <span className="text-2xl font-semibold tabular-nums tracking-tight">{group.day}</span>
                  <span className="text-sm font-medium text-soft">
                    {name} · {weekdayName(year, month, group.day, lang)}
                  </span>
                  <span className="ms-auto h-1.5 w-1.5 self-center rounded-full bg-glow" aria-hidden="true" />
                </>
              ) : (
                <span className="text-lg font-semibold tracking-tight text-soft">{t.timeline.sometimeInMonth(name)}</span>
              )}
            </h2>
            <div className="masonry">
              {group.cards.map((card) => (
                <MemoryTile key={card.id} card={card} lang={lang} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
