import Link from "next/link";
import { listPeople } from "@/lib/memories";
import { mediaUrl, pageContext } from "@/lib/page";
import { keptTranslations } from "@/lib/translate-run";
import { AddPersonForm } from "@/components/AddPersonForm";
import { TitleRow } from "@/components/BackButton";
import { PageTabs } from "@/components/PageTabs";
import { PeopleTree } from "@/components/PeopleTree";
import { nameFor } from "@/lib/names";
import { roleIn } from "@/lib/roles";

/** Everyone here, as a list or as a tree around the person remembered (?view=tree). */
export default async function PeoplePage({ searchParams }: PageProps<"/people">) {
  const view = (await searchParams).view === "tree" ? "tree" : "list";
  const { db, viewer, settings, lang, t } = await pageContext();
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
        <AddPersonForm lang={lang} who={nameFor(settings, lang)} />
        {people.length > 0 && (
          <PageTabs
            label={t.people.title}
            active={view}
            tabs={[
              { key: "list", label: t.people.views.list, href: "/people" },
              { key: "tree", label: t.people.views.tree, href: "/people?view=tree" },
            ]}
          />
        )}
      </header>
      {people.length === 0 && <p className="mb-8 text-soft">{t.people.empty}</p>}
      {view === "tree" && people.length > 0 ? (
        <>
          <p className="-mt-2 mb-6 max-w-2xl text-sm text-soft">{t.people.treeHelp}</p>
          <PeopleTree
            t={t}
            who={nameFor(settings, lang)}
            photo={mediaUrl(settings.invitePhoto)}
            people={people.map((person) => ({
              id: person.id,
              name: person.name,
              relation: person.relation,
              shown: person.relation ? (roleIn(person.relation, lang, settings.defaultLang) ?? kept[`person.relation:${person.id}`] ?? person.relation) : null,
              face: person.face ?? mediaUrl(person.thumb),
            }))}
          />
        </>
      ) : (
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
                    {roleIn(person.relation, lang, settings.defaultLang) ?? kept[`person.relation:${person.id}`] ?? person.relation}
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
      )}
    </div>
  );
}
