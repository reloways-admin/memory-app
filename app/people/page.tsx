import Link from "next/link";
import { listPeople } from "@/lib/memories";
import { mediaUrl, pageContext } from "@/lib/page";
import { keptTranslations } from "@/lib/translate-run";
import { AddPersonForm } from "@/components/AddPersonForm";
import { TitleRow } from "@/components/BackButton";

export default async function PeoplePage() {
  const { db, viewer, lang, t } = await pageContext();
  const people = await listPeople(db);
  // Relations in the reader's language (Schwester, אחות), where a translation is kept.
  const kept = await keptTranslations(
    db,
    people.filter((person) => person.relation?.trim()).map((person) => ({ kind: "person.relation" as const, id: person.id })),
    lang,
    viewer.id,
  );
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <header className="mb-8">
        <TitleRow title={t.people.title} back={{ href: "/", label: t.common.back }} />
        <p className="mt-2 text-soft">{t.people.intro}</p>
      </header>
      {people.length === 0 && <p className="mb-8 text-soft">{t.people.empty}</p>}
      <ul className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
        {people.map((person) => {
          // A member's own photo first: it shows them better than a photo from a memory.
          const thumb = person.face ?? mediaUrl(person.thumb);
          return (
            <li key={person.id}>
              <Link href={`/people/${person.id}`} className="group block">
                <div className="print">
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumb} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-square w-full object-cover" />
                  ) : (
                    <div className="flex aspect-square w-full items-center justify-center bg-glow-soft font-display text-5xl text-glow">
                      {person.name.slice(0, 1)}
                    </div>
                  )}
                </div>
                <p className="mt-3 font-display text-lg leading-tight group-hover:text-glow">{person.name}</p>
                {person.relation && (
                  <p dir="auto" className="text-sm text-soft">
                    {kept[`person.relation:${person.id}`] ?? person.relation}
                  </p>
                )}
                <p className="text-xs text-faint">
                  {t.count.memories(person.count)}
                  {person.firstYear ? ` · ${t.people.years(person.firstYear, person.lastYear ?? person.firstYear)}` : ""}
                </p>
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="mt-12 max-w-md">
        <AddPersonForm lang={lang} />
      </div>
    </div>
  );
}
