import Link from "next/link";
import { listPeople } from "@/lib/memories";
import { mediaUrl, pageContext } from "@/lib/page";
import { AddPersonForm } from "@/components/AddPersonForm";

export default async function PeoplePage() {
  const { db, lang, t } = await pageContext();
  const people = await listPeople(db);
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <header className="mb-8">
        <h1 className="font-display text-4xl font-medium">{t.people.title}</h1>
        <p className="mt-2 text-soft">{t.people.intro}</p>
      </header>
      {people.length === 0 && <p className="mb-8 text-soft">{t.people.empty}</p>}
      <ul className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
        {people.map((person) => {
          const thumb = mediaUrl(person.thumb);
          return (
            <li key={person.id}>
              <Link href={`/people/${person.id}`} className="group block">
                <div className="print">
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumb} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                  ) : (
                    <div className="flex aspect-square w-full items-center justify-center bg-glow-soft font-display text-5xl text-glow">
                      {person.name.slice(0, 1)}
                    </div>
                  )}
                </div>
                <p className="mt-3 font-display text-lg leading-tight group-hover:text-glow">{person.name}</p>
                {person.relation && <p className="text-sm text-soft">{person.relation}</p>}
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
