import Link from "next/link";
import { notFound } from "next/navigation";
import { getPerson, personMemories } from "@/lib/memories";
import { pageContext } from "@/lib/page";
import { nameFor } from "@/lib/names";
import { animalOf, searchWords } from "@/lib/find-words";
import { personCandidates, sameDayCandidates } from "@/lib/find-person";
import { TitleRow } from "@/components/BackButton";
import { FindPerson } from "@/components/FindPerson";

export async function generateMetadata() {
  return { title: "✓" };
}

/**
 * Adding someone's photos by hand, those the site couldn't find by face: from the days they are
 * already in a memory (lib/find-person.ts: sameDayCandidates), or by the words under the photos and
 * the AI's words about them (lib/find-words.ts): their name, and for a dog or a cat its kind. A
 * member taps the ones with them, a batch at a time (components/FindPerson.tsx). The days come first
 * for people; words for an animal, or when there are no days.
 */
export default async function FindPersonPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ q?: string; by?: string }> }) {
  const { id } = await params;
  const { q, by } = await searchParams;
  const { db, lang, t } = await pageContext();
  const person = await getPerson(db, id);
  if (!person) notFound();
  const name = nameFor(person, lang);
  const { names, words } = searchWords(person, q);
  const [byWords, byDay, already] = await Promise.all([personCandidates(db, person.id, names, words), sameDayCandidates(db, person.id), personMemories(db, person.id)]);
  const days = by === "days" || (!by && !q && !animalOf(person.relation) && byDay.total > 0);
  const { total, items } = days ? byDay : byWords;
  const tab = (on: boolean) => `rounded-full px-4 py-2 text-sm font-medium ring-1 ${on ? "bg-ink text-paper ring-ink" : "bg-card ring-line hover:ring-ink/30"}`;
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <TitleRow title={t.find.title(name)} back={{ href: `/people/${person.id}`, label: t.common.back }} />
      <p className="mt-2 max-w-2xl text-soft">{days ? t.find.daysHelp(name) : t.find.help(name)}</p>
      {!days && animalOf(person.relation) && !q && <p className="mt-2 max-w-2xl text-sm text-soft">{t.find.animal}</p>}
      <p className="mt-2 max-w-2xl text-sm text-soft">{t.find.faceNote(name)}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href={`/people/${person.id}/find?by=days`} aria-current={days ? "page" : undefined} className={tab(days)}>
          {t.find.byDays(byDay.total)}
        </Link>
        <Link href={`/people/${person.id}/find?by=words`} aria-current={days ? undefined : "page"} className={tab(!days)}>
          {t.find.byWords(byWords.total)}
        </Link>
      </div>
      <p className="mt-2 text-sm text-faint">{t.find.already(already.length)}</p>
      <FindPerson
        key={`${person.id}:${days ? "days" : (q ?? "")}`}
        lang={lang}
        personId={person.id}
        name={name}
        words={q ? words : [...names, ...words]}
        typed={q ?? ""}
        items={items}
        total={total}
        byDays={days}
      />
    </div>
  );
}
