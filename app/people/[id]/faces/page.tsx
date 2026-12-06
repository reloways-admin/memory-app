import { notFound } from "next/navigation";
import { and, count, eq, gte, isNotNull } from "drizzle-orm";
import { isAdmin } from "@/lib/auth";
import { faceScans, faces, members, memories, people } from "@/lib/db/schema";
import { getPerson } from "@/lib/memories";
import { pageContext } from "@/lib/page";
import { nameFor } from "@/lib/names";
import { TitleRow } from "@/components/BackButton";
import { FaceFinder } from "@/components/faces/FaceFinder";

export async function generateMetadata() {
  return { title: "✓" };
}

/**
 * Finding someone in the photos by their face (lib/faces.ts, components/faces/FaceFinder.tsx):
 * only while an admin has faces turned on, and never someone who asked not to be found.
 */
export default async function PersonFacesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, viewer, settings, lang, t } = await pageContext();
  const person = await getPerson(db, id);
  if (!person) notFound();
  const name = nameFor(person, lang);
  const isPhoto = and(eq(memories.kind, "photo"), isNotNull(memories.fullPath));
  const [[total], [done], [named], [row], [mine]] = await Promise.all([
    db.select({ n: count() }).from(memories).where(isPhoto),
    db.select({ n: count() }).from(faceScans).innerJoin(memories, eq(memories.id, faceScans.memoryId)).where(and(isPhoto, gte(faceScans.faces, 0))),
    db.select({ n: count() }).from(faces).where(eq(faces.personId, person.id)),
    db.select({ out: people.faceOptOut }).from(people).where(eq(people.id, person.id)).limit(1),
    db.select({ personId: members.personId }).from(members).where(eq(members.id, viewer.id)).limit(1),
  ]);
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <TitleRow title={t.faces.title(name)} back={{ href: `/people/${person.id}`, label: t.common.back }} />
      <FaceFinder
        lang={lang}
        personId={person.id}
        name={name}
        on={settings.facesOn}
        admin={isAdmin(viewer)}
        own={mine?.personId === person.id}
        optedOut={!!row?.out}
        progress={{ done: Number(done?.n ?? 0), total: Number(total?.n ?? 0) }}
        named={Number(named?.n ?? 0)}
      />
    </div>
  );
}
