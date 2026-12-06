import { asc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { faces, memoryPeople, people } from "@/lib/db/schema";
import { clearFace, strayFaces } from "@/lib/faces";
import { getMemory } from "@/lib/memories";
import { mediaUrl, pageContext } from "@/lib/page";
import { nameFor } from "@/lib/names";
import { TitleRow } from "@/components/BackButton";
import { PhotoFaces } from "@/components/faces/PhotoFaces";

export async function generateMetadata() {
  return { title: "✓" };
}

/**
 * The faces found on one photo, with who each one is (lib/faces.ts): any face can be named, or put
 * right when it was named wrong (app/face-actions.ts: fixFace). Only while faces are on, and not for
 * someone who sees only the selection (pageContext sends them home).
 */
export default async function PhotoFacesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, settings, lang, t, viewer } = await pageContext();
  const card = await getMemory(db, id);
  if (!card || card.hiddenAt || !settings.facesOn) notFound();
  const src = mediaUrl(card.fullPath);
  if (!src) notFound();
  const [all, everyone, who] = await Promise.all([
    db.select({ id: faces.id, box: faces.box, personId: faces.personId, score: faces.score, auto: faces.auto, ignored: faces.ignored }).from(faces).where(eq(faces.memoryId, card.id)).orderBy(asc(faces.id)),
    db.select({ id: people.id, name: people.name, names: people.names, out: people.faceOptOut }).from(people).orderBy(asc(people.name)),
    db.select({ id: memoryPeople.personId }).from(memoryPeople).where(eq(memoryPeople.memoryId, card.id)),
  ]);
  // Not the bits of a face the finder took for faces of their own (an ear, a chin: lib/faces.ts).
  const stray = strayFaces(all);
  const found = all.filter((face) => !stray.has(face.id));
  const names = new Map(everyone.map((person) => [person.id, nameFor(person, lang)]));
  const choices = everyone
    .filter((person) => !person.out)
    .map((person) => ({ id: person.id, name: names.get(person.id) ?? person.name }))
    .sort((a, b) => a.name.localeCompare(b.name, lang));
  // Once every clear face here is named: the people in "Who's in it" whose face isn't on it, to be
  // taken off by whoever may edit the photo (app/actions.ts: removeFromPhoto).
  const named = new Set(found.flatMap((face) => (face.personId ? [face.personId] : [])));
  const allNamed = named.size > 0 && !found.some((face) => !face.personId && !face.ignored && clearFace(face.score));
  const extras = allNamed ? who.filter((row) => !named.has(row.id)).map((row) => ({ id: row.id, name: names.get(row.id) ?? "" })) : [];
  const canEdit = isAdmin(viewer) || card.authorId === viewer.id;
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <TitleRow title={t.faces.fixLink} back={{ href: `/m/${card.id}`, label: t.faces.fixBack }} />
      <PhotoFaces
        lang={lang}
        src={src}
        size={card.width && card.height ? { width: card.width, height: card.height } : null}
        faces={found.map((face) => ({ id: face.id, box: face.box, personId: face.personId, name: face.personId ? (names.get(face.personId) ?? null) : null, auto: face.auto, ignored: face.ignored }))}
        people={choices}
        memoryId={card.id}
        extras={canEdit ? extras : []}
        inPhoto={who.map((row) => row.id)}
        canConfirm={isAdmin(viewer)}
      />
    </div>
  );
}
