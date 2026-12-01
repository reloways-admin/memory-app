import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { isAdmin } from "@/lib/auth";
import { members } from "@/lib/db/schema";
import { getPerson, oftenTogether, personMemories } from "@/lib/memories";
import { maybeTranslated, pageContext } from "@/lib/page";
import { aiEnabled } from "@/lib/ai";
import { cardRefs, personRefs } from "@/lib/translate";
import { keptTranslations } from "@/lib/translate-run";
import { nameFor } from "@/lib/names";
import { PageTranslate, Translatable } from "@/components/Translate";
import { MakeShowButton } from "@/components/shows/MakeShowButton";
import { MemoryTile } from "@/components/MemoryTile";

import { EntityEditor } from "@/components/EntityEditor";
import { TitleRow } from "@/components/BackButton";

export default async function PersonPage({ params, searchParams }: PageProps<"/people/[id]">) {
  const { id } = await params;
  const translated = (await searchParams).tr !== "0";
  const { db, viewer, lang, t } = await pageContext();
  const person = await getPerson(db, id);
  // Their own card: they may say who they are (lib: updatePerson allows only them or an admin).
  const own = (await db.select({ personId: members.personId }).from(members).where(eq(members.id, viewer.id)).limit(1))[0]?.personId === id;
  if (!person) notFound();
  const [original, together] = await Promise.all([personMemories(db, id), oftenTogether(db, id)]);
  const cards = await maybeTranslated(db, original, lang, translated);
  const years = cards.map((card) => card.year).filter((year): year is number => year !== null);
  // The name as the reader's language writes it, the original under it; relation and words translated.
  const name = nameFor(person, lang);
  const kept = await keptTranslations(db, personRefs(person.id), lang, viewer.id);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <header className="mb-10">
        <TitleRow title={name} className="font-display text-5xl font-medium" back={{ href: "/people", label: t.common.back }} />
        {name !== person.name && (
          <p dir="auto" className="mt-1 text-sm text-faint">
            {person.name}
          </p>
        )}
        <Translatable
          lang={lang}
          canTranslate={aiEnabled()}
          kept={kept}
          parts={[{ kind: "person.relation", id: person.id, text: person.relation ?? "", className: "mt-2 text-lg text-soft" }]}
        />
        <p className="mt-2 text-sm text-faint">
          {t.count.memories(cards.length)}
          {years.length ? ` · ${t.people.years(Math.min(...years), Math.max(...years))}` : ""}
        </p>
        <Translatable
          lang={lang}
          canTranslate={aiEnabled()}
          kept={kept}
          parts={[{ kind: "person.about", id: person.id, text: person.about ?? "", className: "words mt-5 max-w-prose text-lg leading-relaxed" }]}
        />
        {cards.length > 0 && (
          <div className="mt-5 flex flex-wrap gap-2">
            <MakeShowButton
              label={t.shows.fromHere}
              title={name}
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
          canEditRole={isAdmin(viewer) || own}
          value={{ id: person.id, name: person.name, names: person.names, relation: person.relation, about: person.about }}
        />
      </div>
    </div>
  );
}
