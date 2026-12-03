import { asc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { faces, people } from "@/lib/db/schema";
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
  const { db, settings, lang, t } = await pageContext();
  const card = await getMemory(db, id);
  if (!card || card.hiddenAt || !settings.facesOn) notFound();
  const src = mediaUrl(card.fullPath);
  if (!src) notFound();
  const [found, everyone] = await Promise.all([
    db.select({ id: faces.id, box: faces.box, personId: faces.personId }).from(faces).where(eq(faces.memoryId, card.id)).orderBy(asc(faces.id)),
    db.select({ id: people.id, name: people.name, names: people.names, out: people.faceOptOut }).from(people).orderBy(asc(people.name)),
  ]);
  const names = new Map(everyone.map((person) => [person.id, nameFor(person, lang)]));
  const choices = everyone
    .filter((person) => !person.out)
    .map((person) => ({ id: person.id, name: names.get(person.id) ?? person.name }))
    .sort((a, b) => a.name.localeCompare(b.name, lang));
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <TitleRow title={t.faces.fixLink} back={{ href: `/m/${card.id}`, label: t.faces.fixBack }} />
      <PhotoFaces
        lang={lang}
        src={src}
        faces={found.map((face) => ({ id: face.id, box: face.box, personId: face.personId, name: face.personId ? (names.get(face.personId) ?? null) : null }))}
        people={choices}
      />
    </div>
  );
}
