import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { getPerson, oftenTogether, personMemories } from "@/lib/memories";
import { maybeTranslated, pageContext } from "@/lib/page";
import { aiEnabled } from "@/lib/ai";
import { cardRefs } from "@/lib/translate";
import { PageTranslate } from "@/components/Translate";
import { MakeShowButton } from "@/components/shows/MakeShowButton";
import { MemoryTile } from "@/components/MemoryTile";
import { ChevronIcon } from "@/components/Icons";
import { EntityEditor } from "@/components/EntityEditor";

export default async function PersonPage({ params, searchParams }: PageProps<"/people/[id]">) {
  const { id } = await params;
  const translated = (await searchParams).tr === "1";
  const { db, viewer, lang, t } = await pageContext();
  const person = await getPerson(db, id);
  if (!person) notFound();
  const [original, together] = await Promise.all([personMemories(db, id), oftenTogether(db, id)]);
  const cards = await maybeTranslated(db, original, lang, translated);
  const years = cards.map((card) => card.year).filter((year): year is number => year !== null);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <nav className="mb-6 text-sm text-soft">
        <Link href="/people" className="inline-flex items-center gap-1 hover:text-ink">
          <ChevronIcon dir="back" size={16} />
          {t.people.title}
        </Link>
      </nav>
      <header className="mb-10">
        <h1 className="font-display text-5xl font-medium">{person.name}</h1>
        {person.relation && <p className="mt-2 text-lg text-soft">{person.relation}</p>}
        <p className="mt-2 text-sm text-faint">
          {t.count.memories(cards.length)}
          {years.length ? ` · ${t.people.years(Math.min(...years), Math.max(...years))}` : ""}
        </p>
        {person.about && <p className="words mt-5 max-w-prose text-lg leading-relaxed">{person.about}</p>}
        {cards.length > 0 && (
          <div className="mt-5 flex flex-wrap gap-2">
            <MakeShowButton
              label={t.shows.fromHere}
              title={person.name}
              memoryIds={original.filter((card) => card.kind !== "video").map((card) => card.id)}
            />
            {aiEnabled() && <PageTranslate lang={lang} refs={cardRefs(original)} active={translated} />}
          </div>
        )}
      </header>

      {together.length > 0 && (
        <section className="mb-10">
          <h2 className="mb-3 text-sm text-soft">{t.people.oftenWith}</h2>
          <div className="flex flex-wrap gap-2">
            {together.map((other) => (
              <Link key={other.id} href={`/people/${other.id}`} className="rounded-full border border-line bg-card px-3 py-1 text-sm hover:border-ink">
                {other.name} <span className="text-faint">· {other.count}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {cards.length === 0 ? (
        <p className="text-soft">{t.people.noMemories}</p>
      ) : (
        <div className="masonry">
          {cards.map((card) => (
            <MemoryTile key={card.id} card={card} lang={lang} showDate />
          ))}
        </div>
      )}

      <div className="mt-14 max-w-xl">
        <EntityEditor
          kind="person"
          lang={lang}
          canDelete={isAdmin(viewer)}
          value={{ id: person.id, name: person.name, relation: person.relation, about: person.about }}
        />
      </div>
    </div>
  );
}
