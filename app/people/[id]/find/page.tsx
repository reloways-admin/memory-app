import { notFound } from "next/navigation";
import { getPerson, personMemories } from "@/lib/memories";
import { pageContext } from "@/lib/page";
import { nameFor } from "@/lib/names";
import { animalOf, searchWords } from "@/lib/find-words";
import { personCandidates } from "@/lib/find-person";
import { TitleRow } from "@/components/BackButton";
import { FindPerson } from "@/components/FindPerson";

export async function generateMetadata() {
  return { title: "✓" };
}

/**
 * Finding someone's photos among all of them, by the words under the photos and the AI's words
 * about them (lib/find-words.ts): their name, and for a dog or a cat its kind. A member taps the
 * ones with them, a batch at a time (components/FindPerson.tsx).
 */
export default async function FindPersonPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ q?: string }> }) {
  const { id } = await params;
  const { q } = await searchParams;
  const { db, lang, t } = await pageContext();
  const person = await getPerson(db, id);
  if (!person) notFound();
  const name = nameFor(person, lang);
  const { names, words } = searchWords(person, q);
  const [{ total, items }, already] = await Promise.all([personCandidates(db, person.id, names, words), personMemories(db, person.id)]);
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <TitleRow title={t.find.title(name)} back={{ href: `/people/${person.id}`, label: t.common.back }} />
      <p className="mt-2 max-w-2xl text-soft">{t.find.help(name)}</p>
      {animalOf(person.relation) && !q && <p className="mt-2 max-w-2xl text-sm text-soft">{t.find.animal}</p>}
      <p className="mt-2 text-sm text-faint">{t.find.already(already.length)}</p>
      <FindPerson key={`${person.id}:${q ?? ""}`} lang={lang} personId={person.id} name={name} words={q ? words : [...names, ...words]} typed={q ?? ""} items={items} total={total} />
    </div>
  );
}
