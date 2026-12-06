import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { isAdmin } from "@/lib/auth";
import { onlyCalm } from "@/lib/calm";
import { people } from "@/lib/db/schema";
import { photosToAsk } from "@/lib/face-fix";
import { nameFor } from "@/lib/names";
import { mediaUrl, pageContext } from "@/lib/page";
import { TitleRow } from "@/components/BackButton";
import { WhoQuestions } from "@/components/faces/WhoQuestions";

export const metadata = { title: "?" };

/**
 * "Who's in the photo?": the photos whose names and faces don't match yet, asked one face at a time
 * (components/faces/WhoQuestions.tsx). An admin is asked about every photo; anyone else about the
 * photos they added. Only while faces are on, for members who see more than the selection.
 */
export default async function WhoPage({ searchParams }: { searchParams: Promise<{ person?: string }> }) {
  // From someone's page: only the photos about them (named on a face, or in "Who's in the photo").
  const { person } = await searchParams;
  const { db, viewer, settings, lang, t, calm } = await pageContext();
  if (!settings.facesOn || onlyCalm(calm.ready, calm.access)) notFound();
  const f = t.faces;
  const [photos, everyone] = await Promise.all([
    photosToAsk(db, isAdmin(viewer) ? null : viewer.id, 400, person),
    db.select({ id: people.id, name: people.name, names: people.names }).from(people).where(eq(people.faceOptOut, false)).orderBy(asc(people.name)),
  ]);
  const about = person ? everyone.find((one) => one.id === person) : undefined;
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <TitleRow title={about ? f.whoTitleOf(nameFor(about, lang)) : f.whoTitle} back={{ href: about ? `/people/${about.id}` : "/people", label: t.common.back }} />
      <p className="mt-2 max-w-prose text-sm text-soft md:text-base">{f.whoHelp}</p>
      {photos.length > 0 && <p className="mt-2 text-sm font-medium">{f.whoCount(photos.length)}</p>}
      <WhoQuestions
        lang={lang}
        people={everyone.map((person) => ({ id: person.id, name: nameFor(person, lang) }))}
        photos={photos.flatMap((photo) => {
          const src = mediaUrl(photo.full);
          return src ? [{ memoryId: photo.memoryId, src, width: photo.width, height: photo.height, faces: photo.faces, options: photo.options, extras: photo.extras }] : [];
        })}
      />
      {isAdmin(viewer) && (
        <p className="mt-10 text-sm">
          <Link href="/faces" className="text-soft underline-offset-2 hover:text-ink hover:underline">
            {f.hubLink}
          </Link>
        </p>
      )}
    </div>
  );
}
