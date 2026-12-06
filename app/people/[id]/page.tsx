import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { asc, eq, ne } from "drizzle-orm";
import { isAdmin } from "@/lib/auth";
import { members, people } from "@/lib/db/schema";
import { likelySame, mergedInto } from "@/lib/people-merge";
import { getPerson, oftenTogether, personMemories, personPicture } from "@/lib/memories";
import { maybeTranslated, mediaUrl, pageContext, personPictureUrl } from "@/lib/page";
import { aiEnabled } from "@/lib/ai";
import { cardRefs, personRefs } from "@/lib/translate";
import { keptTranslations } from "@/lib/translate-run";
import { nameFor } from "@/lib/names";
import { PageTranslate, Translatable } from "@/components/Translate";
import { MakeShowButton } from "@/components/shows/MakeShowButton";
import { MemoryTile } from "@/components/MemoryTile";

import { EntityEditor } from "@/components/EntityEditor";
import { MergePerson } from "@/components/MergePerson";
import { PortraitPicker } from "@/components/PortraitPicker";
import { TitleRow } from "@/components/BackButton";
import { Avatar } from "@/components/Avatar";
import { roleIn } from "@/lib/roles";

export default async function PersonPage({ params, searchParams }: PageProps<"/people/[id]">) {
  const { id } = await params;
  const translated = (await searchParams).tr !== "0";
  const { db, viewer, settings, lang, t } = await pageContext();
  const person = await getPerson(db, id);
  // Their own card: they may say who they are (lib: updatePerson allows only them or an admin).
  const own = (await db.select({ personId: members.personId }).from(members).where(eq(members.id, viewer.id)).limit(1))[0]?.personId === id;
  if (!person) {
    // A card that was made one with another: its old link leads there.
    const into = await mergedInto(db, id);
    if (into) redirect(`/people/${into}`);
    notFound();
  }
  const [original, together, picture] = await Promise.all([personMemories(db, id), oftenTogether(db, id), personPicture(db, id)]);
  const cards = await maybeTranslated(db, original, lang, translated);
  const years = cards.map((card) => card.year).filter((year): year is number => year !== null);
  // The name as the reader's language writes it, the original under it; relation and words translated.
  const name = nameFor(person, lang);
  const kept = await keptTranslations(db, personRefs(person.id), lang, viewer.id);
  // A role chosen from the picker reads in every language as it is; other words are translated.
  const role = roleIn(person.relation, lang, settings.defaultLang);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <header className="mb-10">
        <div className="flex items-center gap-4 sm:gap-6">
          {/* The person remembered: the place's own portrait (as on People), not the newest photo they are in. */}
          <Avatar
            name={name}
            src={(person.id === settings.subjectPersonId && !picture.portraitManual ? mediaUrl(settings.invitePhoto) : null) ?? personPictureUrl(picture)}
            size={96}
            className="h-20! w-20! sm:h-28! sm:w-28!"
          />
          <div className="min-w-0 flex-1">
            <TitleRow title={name} className="font-display text-4xl font-medium sm:text-5xl" back={{ href: "/people", label: t.common.back }} />
            {name !== person.name && (
              <p className="mt-1 text-sm text-faint">
                <bdi>{person.name}</bdi>
              </p>
            )}
            {role ? (
              <p className="mt-1.5 text-lg text-soft">{role}</p>
            ) : (
              <Translatable
                lang={lang}
                canTranslate={aiEnabled()}
                kept={kept}
                parts={[{ kind: "person.relation", id: person.id, text: person.relation ?? "", className: "mt-1.5 text-lg text-soft" }]}
              />
            )}
            <p className="mt-1.5 text-sm text-faint">
              {t.count.memories(cards.length)}
              {years.length ? ` · ${t.people.years(Math.min(...years), Math.max(...years))}` : ""}
            </p>
          </div>
        </div>
        <Translatable
          lang={lang}
          canTranslate={aiEnabled()}
          kept={kept}
          parts={[{ kind: "person.about", id: person.id, text: person.about ?? "", className: "words mt-5 max-w-prose text-lg leading-relaxed" }]}
        />
        <div className="mt-6 flex flex-wrap items-start gap-2">
          <EntityEditor
            kind="person"
            lang={lang}
            canDelete={isAdmin(viewer)}
            canEditRole={isAdmin(viewer) || own}
            value={{ id: person.id, name: person.name, names: person.names, relation: person.relation, about: person.about }}
          />
          <Link href={`/people/${person.id}/find`} className="rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/30">
            {t.find.button(name)}
          </Link>
          {(settings.facesOn || isAdmin(viewer)) && (
            <Link href={`/people/${person.id}/faces`} className="rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/30">
              {t.faces.button(name)}
            </Link>
          )}
          {cards.length > 0 && (
            <>
              <MakeShowButton
                label={t.shows.fromHere}
                title={name}
                memoryIds={original.filter((card) => card.kind !== "video").map((card) => card.id)}
              />
              {aiEnabled() && <PageTranslate lang={lang} refs={cardRefs(original)} active={translated} />}
            </>
          )}
        </div>
        {(isAdmin(viewer) || own) && (
          <PortraitPicker
            lang={lang}
            personId={person.id}
            manual={picture.portraitManual}
            photos={original.flatMap((card) => (card.kind === "photo" && card.thumbPath && mediaUrl(card.thumbPath) ? [{ id: card.id, thumb: mediaUrl(card.thumbPath)! }] : []))}
          />
        )}
        {isAdmin(viewer) && (
          <MergePerson
            lang={lang}
            personId={person.id}
            name={name}
            others={(await db.select({ id: people.id, name: people.name, names: people.names }).from(people).where(ne(people.id, person.id)).orderBy(asc(people.name))).map((other) => ({ id: other.id, name: nameFor(other, lang) }))}
            likely={await likelySame(db, person.id)}
          />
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

    </div>
  );
}
