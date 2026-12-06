import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, asc, count, eq, ne } from "drizzle-orm";
import { isAdmin } from "@/lib/auth";
import { faces, members, memories, people } from "@/lib/db/schema";
import { likelySame, mergedInto } from "@/lib/people-merge";
import { photoStamps } from "@/lib/face-fix";
import { getPerson, oftenTogether, personMemories, personPicture, SHOWN } from "@/lib/memories";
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
import { SiteFound } from "@/components/faces/SiteFound";
import { PersonScan } from "@/components/faces/PersonScan";
import { MoreMenu } from "@/components/MoreMenu";
import { TitleRow } from "@/components/BackButton";
import { Avatar } from "@/components/Avatar";
import { roleIn } from "@/lib/roles";

export default async function PersonPage({ params, searchParams }: PageProps<"/people/[id]">) {
  const { id } = await params;
  const asked = await searchParams;
  const translated = asked.tr !== "0";
  // Going through their photos (admins): a process of its own, apart from browsing (components/faces/PersonScan.tsx).
  const scanning = asked.scan === "1";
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
  // For admins, where each of their photos stands (lib/face-fix.ts: photoStamps): a small mark on it, and the counts.
  const stamps = settings.facesOn && isAdmin(viewer) ? await photoStamps(db, original.filter((card) => card.kind === "photo").map((card) => card.id)) : null;
  const counted = { confirmed: 0, site: 0, look: 0 };
  for (const stamp of stamps?.values() ?? []) counted[stamp] += 1;
  // The faces the site named for them by itself that nobody checked yet: gone through right here (SiteFound).
  const unchecked =
    settings.facesOn && isAdmin(viewer)
      ? Number(
          (await db.select({ n: count() }).from(faces).innerJoin(memories, eq(memories.id, faces.memoryId)).where(and(eq(faces.personId, person.id), eq(faces.auto, true), SHOWN)))[0]?.n ?? 0,
        )
      : 0;
  const scan = scanning && stamps;
  const scanItems = (kind: "look" | "site") =>
    original.flatMap((card) => (stamps?.get(card.id) === kind && card.thumbPath && mediaUrl(card.thumbPath) ? [{ id: card.id, thumb: mediaUrl(card.thumbPath)!, label: card.title || card.text.slice(0, 80) || name }] : []));
  const markOf = (id: string) => {
    const stamp = stamps?.get(id);
    return stamp ? { kind: stamp, meaning: `${t.faces.stamp[stamp]}: ${t.faces.stampHelp[stamp]}` } : undefined;
  };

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
        {/* The few things used most; the rest under "More" (components/MoreMenu.tsx). */}
        <div className="mt-6 flex flex-wrap items-start gap-2">
          <EntityEditor
            kind="person"
            lang={lang}
            canDelete={isAdmin(viewer)}
            canEditRole={isAdmin(viewer) || own}
            value={{ id: person.id, name: person.name, names: person.names, relation: person.relation, about: person.about }}
          />
          <Link href={`/people/${person.id}/find`} className="rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/30">
            {t.find.buttonShort}
          </Link>
          <MoreMenu label={t.faces.personMore}>
            {(settings.facesOn || isAdmin(viewer)) && (
              <Link href={`/people/${person.id}/faces`} className="rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/30">
                {t.faces.button(name)}
              </Link>
            )}
            {cards.length > 0 && (
              <MakeShowButton
                label={t.shows.fromHere}
                title={name}
                memoryIds={original.filter((card) => card.kind !== "video").map((card) => card.id)}
              />
            )}
            {cards.length > 0 && aiEnabled() && <PageTranslate lang={lang} refs={cardRefs(original)} active={translated} />}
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
          </MoreMenu>
        </div>
        {/* For admins, one card for their photos and faces: where they stand, and what to do next. */}
        {stamps && (stamps.size > 0 || unchecked > 0) && <SiteFound lang={lang} personId={person.id} name={name} count={unchecked} counts={counted} scanning={!!scan} />}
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

      {scan ? (
        <PersonScan lang={lang} look={scanItems("look")} site={scanItems("site")} />
      ) : cards.length === 0 ? (
        <p className="text-soft">{t.people.noMemories}</p>
      ) : (
        <div className="masonry">
          {cards.map((card) => (
            <MemoryTile key={card.id} card={card} lang={lang} showDate mark={markOf(card.id)} />
          ))}
        </div>
      )}

    </div>
  );
}
