import Link from "next/link";
import { notFound } from "next/navigation";
import { and, count, eq } from "drizzle-orm";
import { isAdmin } from "@/lib/auth";
import { faces, memories, people } from "@/lib/db/schema";
import { photosNotFound, stampCounts } from "@/lib/face-fix";
import { knownFaces } from "@/lib/face-job";
import { groupList } from "@/lib/face-sweep";
import { FACES_TO_LEARN } from "@/lib/faces";
import { SHOWN } from "@/lib/memories";
import { nameFor } from "@/lib/names";
import { pageContext } from "@/lib/page";
import { TitleRow } from "@/components/BackButton";
import { FaceGroups } from "@/components/faces/FaceGroups";

export const metadata = { title: "✓" };

/**
 * Faces to look at, in one place, for admins (lib/face-sweep.ts, lib/face-fix.ts): the groups of
 * unknown faces to name once ("Who is this?"), what the site named by itself and nobody checked yet,
 * and the names in "Who's in it" that don't match the faces. Each person's own faces page is where
 * the last two are gone through and taken back.
 */
export default async function FacesPage() {
  const { db, viewer, settings, lang, t } = await pageContext();
  if (!isAdmin(viewer)) notFound();
  const f = t.faces;
  if (!settings.facesOn) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
        <TitleRow title={f.hubTitle} back={{ href: "/people", label: t.common.back }} />
        <p className="mt-6 text-soft">{f.off}</p>
        <Link href="/family?tab=ai" className="btn-primary mt-4 inline-block rounded-full px-5 py-2.5 text-sm font-medium">
          {f.turnOn}
        </Link>
      </div>
    );
  }
  const [groups, everyone, unchecked, known, counts] = await Promise.all([
    groupList(db),
    db.select({ id: people.id, name: people.name, names: people.names, out: people.faceOptOut }).from(people),
    db
      .select({ personId: faces.personId, n: count() })
      .from(faces)
      .innerJoin(memories, eq(memories.id, faces.memoryId))
      .where(and(eq(faces.auto, true), SHOWN))
      .groupBy(faces.personId),
    knownFaces(db),
    stampCounts(db),
  ]);
  const nameOf = (id: string | null) => {
    const person = everyone.find((one) => one.id === id);
    return person ? nameFor(person, lang) : "?";
  };
  const mismatch = (
    await Promise.all(
      [...known.entries()].filter(([, own]) => own.length >= FACES_TO_LEARN).map(async ([personId, own]) => ({ personId, n: (await photosNotFound(db, personId, own)).length })),
    )
  ).filter((row) => row.n > 0);
  const options = everyone.filter((person) => !person.out).map((person) => ({ id: person.id, name: nameFor(person, lang) }));
  const line = "flex items-center justify-between gap-3 border-t border-line py-2.5 text-sm first:border-t-0";

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <TitleRow title={f.hubTitle} back={{ href: "/people", label: t.common.back }} />
      <p className="mt-2 max-w-prose text-soft">{f.hubHelp}</p>
      <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-soft">
        <span>{f.stampsAll}</span>
        <span className="font-medium text-ink">{f.stampCounts(counts.confirmed, counts.site, counts.look)}</span>
      </p>
      {!settings.facesAuto && <p className="mt-3 max-w-prose rounded-[14px] bg-raised px-4 py-3 text-sm text-soft">{f.autoOff}</p>}

      <p className="mt-4">
        <Link href="/who" className="rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/30">
          {f.whoTitle}
        </Link>
      </p>

      <FaceGroups lang={lang} people={options} groups={groups} />

      <section className="mt-10">
        <h2 className="text-xl font-semibold">{f.uncheckedTitle}</h2>
        {unchecked.filter((row) => row.personId).length === 0 ? (
          <p className="mt-3 text-soft">{f.nothingHere}</p>
        ) : (
          <div className="mt-3 rounded-[20px] bg-card px-5 py-2 ring-1 ring-line">
            {unchecked
              .filter((row) => row.personId)
              .sort((a, b) => Number(b.n) - Number(a.n))
              .map((row) => (
                <Link key={row.personId} href={`/people/${row.personId}/faces`} className={`${line} hover:text-glow`}>
                  <span>{f.uncheckedLine(nameOf(row.personId), Number(row.n))}</span>
                  <span aria-hidden="true">›</span>
                </Link>
              ))}
          </div>
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold">{f.mismatchTitle}</h2>
        {mismatch.length === 0 ? (
          <p className="mt-3 text-soft">{f.nothingHere}</p>
        ) : (
          <div className="mt-3 rounded-[20px] bg-card px-5 py-2 ring-1 ring-line">
            {mismatch
              .sort((a, b) => b.n - a.n)
              .map((row) => (
                <Link key={row.personId} href={`/people/${row.personId}/faces`} className={`${line} hover:text-glow`}>
                  <span>{f.mismatchLine(nameOf(row.personId), row.n)}</span>
                  <span aria-hidden="true">›</span>
                </Link>
              ))}
          </div>
        )}
      </section>
    </div>
  );
}
