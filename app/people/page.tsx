import Link from "next/link";
import { onlyCalm } from "@/lib/calm";
import { photosToAsk } from "@/lib/face-fix";
import { listPeople } from "@/lib/memories";
import { mediaUrl, pageContext, personPictureUrl } from "@/lib/page";
import { keptTranslations } from "@/lib/translate-run";
import { AddPersonForm } from "@/components/AddPersonForm";
import { TitleRow } from "@/components/BackButton";
import { PageTabs } from "@/components/PageTabs";
import { PeopleTree } from "@/components/PeopleTree";
import { nameFor } from "@/lib/names";
import { roleIn } from "@/lib/roles";
import { isAdmin } from "@/lib/auth";
import { lifeSpan } from "@/lib/dates";
import { Avatar } from "@/components/Avatar";
import { SubjectMake } from "@/components/SubjectMake";

/**
 * Everyone here, as a list or as a tree around the person remembered (?view=tree). The person
 * remembered has a card of their own at the top (app/subject-actions.ts), not among the others.
 */
export default async function PeoplePage({ searchParams }: PageProps<"/people">) {
  const view = (await searchParams).view === "tree" ? "tree" : "list";
  const { db, viewer, settings, lang, t, calm } = await pageContext();
  const everyone = await listPeople(db);
  // Faces to confirm (app/faces), the one place for them: for an admin always while faces are on; anyone else
  // only while photos they added have names and faces that don't match. The count is those photos.
  const facesHere = settings.facesOn && !onlyCalm(calm.ready, calm.access);
  const toAsk = facesHere ? (await photosToAsk(db, isAdmin(viewer) ? null : viewer.id)).length : 0;
  const subject = settings.subjectPersonId ? (everyone.find((person) => person.id === settings.subjectPersonId) ?? null) : null;
  const people = everyone.filter((person) => person.id !== settings.subjectPersonId);
  const who = nameFor(settings, lang);
  // Their photo for invitations, else their own picture (a close-up of their face, lib/portrait.ts).
  const portrait = mediaUrl(settings.invitePhoto) ?? (subject ? personPictureUrl(subject) : null);
  const span = lifeSpan(settings.born, settings.died);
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
        {facesHere && (toAsk > 0 || isAdmin(viewer)) && (
          <Link href="/faces" className="btn-primary mt-4 inline-block rounded-full px-5 py-2.5 text-sm font-medium">
            {toAsk > 0 ? t.faces.hubLinkN(toAsk) : t.faces.hubLink}
          </Link>
        )}
        {/* Someone who should be here: members suggest them to the admins (app/suggest). */}
        {!isAdmin(viewer) && (
          <Link href="/suggest" className="ms-2 mt-4 inline-block rounded-full bg-card px-5 py-2.5 text-sm font-medium ring-1 ring-line hover:ring-ink/30">
            {t.suggest.link}
          </Link>
        )}
        {/* The person remembered: their own card, first and apart, or for an admin the way to make it. */}
        {subject ? (
          <section aria-label={who} className="mt-6 flex flex-wrap items-center gap-5 rounded-[24px] bg-card p-5 ring-1 ring-glow/40 md:p-6">
            <Avatar name={who} src={portrait} size={88} className="ring-2 ring-glow/60" />
            <div className="min-w-0 flex-1 basis-60">
              <p dir="auto" className="font-display text-2xl leading-tight">
                {who}
              </p>
              {span && (
                <p dir="ltr" className="mt-0.5 text-sm tabular-nums text-soft rtl:text-end">
                  {span}
                </p>
              )}
              <p className="mt-1 text-sm font-medium">{t.people.subjectCount(who, subject.count)}</p>
              <p className="mt-2 max-w-xl text-sm text-soft">{t.people.subjectHelp(who)}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href={`/people/${subject.id}`} className="btn-primary rounded-full px-5 py-2.5 text-sm font-medium">
                {t.people.subjectOpen(who)}
              </Link>
              {settings.facesOn && (
                <Link href={`/people/${subject.id}/faces`} className="rounded-full px-5 py-2.5 text-sm font-medium ring-1 ring-line hover:ring-ink/30">
                  {t.faces.button(who)}
                </Link>
              )}
            </div>
          </section>
        ) : isAdmin(viewer) ? (
          <section className="mt-6 flex flex-wrap items-center gap-5 rounded-[24px] bg-card p-5 ring-1 ring-line md:p-6">
            <Avatar name={who} src={portrait} size={64} />
            <div className="min-w-0 flex-1 basis-60">
              <p dir="auto" className="font-display text-xl leading-tight">
                {who}
              </p>
              <p className="mt-1 text-sm text-soft">{t.people.subjectMakeHelp(who)}</p>
            </div>
            <SubjectMake label={t.people.subjectMake(who)} />
          </section>
        ) : null}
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
            who={who}
            photo={portrait}
            whoHref={subject ? `/people/${subject.id}` : null}
            people={people.map((person) => ({
              id: person.id,
              name: person.name,
              relation: person.relation,
              shown: person.relation ? (roleIn(person.relation, lang, settings.defaultLang) ?? kept[`person.relation:${person.id}`] ?? person.relation) : null,
              face: personPictureUrl(person),
            }))}
          />
        </>
      ) : (
      <ul className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
        {people.map((person) => {
          // A picture picked for them, their own photo, or the close-up of their face (lib/page.ts: personPictureUrl).
          const thumb = personPictureUrl(person);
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
