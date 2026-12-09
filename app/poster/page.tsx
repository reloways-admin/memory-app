import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { TitleRow } from "@/components/BackButton";
import { PosterMaker, type PosterItem, type PosterPhoto } from "@/components/poster/PosterMaker";
import { reachOf, visibleWhere } from "@/lib/calm-access";
import { inSelection } from "@/lib/calm";
import { lifeSpan } from "@/lib/dates";
import { faces, memories } from "@/lib/db/schema";
import { SHOWN } from "@/lib/memories";
import { nameFor } from "@/lib/names";
import { mediaUrl, pageContext } from "@/lib/page";
import type { Box } from "@/lib/poster";

/**
 * One printed page of the whole life (lib/poster.ts): every memory this member sees, as small
 * tiles in time order, or one photo of them built from all the others. Made in the browser
 * (components/poster/PosterMaker.tsx), downloaded as an A5 PDF or JPEG. Open to everyone:
 * someone who sees only the selection prints the selection and their own personal memories, as
 * they see them.
 */
export default async function PosterPage({ searchParams }: PageProps<"/poster">) {
  const { db, viewer, settings, lang, t } = await pageContext({ quiet: true });
  // A photo chosen from all of them (PosterMaker's picker): first in the mosaic's row, if it is one they see.
  const asked = (await searchParams).photo;
  const picked = typeof asked === "string" && /^[a-z0-9]{8,20}$/.test(asked) ? asked : null;
  const reach = await reachOf(db, settings, viewer);
  const seen = and(visibleWhere(reach), SHOWN);
  const rows = await db
    .select({
      id: memories.id,
      kind: memories.kind,
      year: memories.year,
      month: memories.month,
      day: memories.day,
      takenAt: memories.takenAt,
      createdAt: memories.createdAt,
      thumb: memories.thumbPath,
      full: memories.fullPath,
      best: memories.bestPath,
      calm: memories.calm,
    })
    .from(memories)
    .where(seen);
  // In time, as on the timeline; memories without a year at the end (on the timeline they come first).
  const at = (row: (typeof rows)[number]) => [row.year ?? 99999, row.month ?? 0, row.day ?? 0, row.takenAt?.getTime() ?? 0, row.createdAt.getTime()];
  rows.sort((a, b) => {
    const x = at(a);
    const y = at(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
    return a.id.localeCompare(b.id);
  });
  const items: PosterItem[] = rows.flatMap((row): PosterItem[] => {
    const kind = (row.kind === "photo" || row.kind === "video") && row.thumb ? "p" : row.kind === "chat" || row.kind === "story" ? "w" : row.kind === "audio" ? "a" : null;
    return kind ? [[row.id, kind, row.year, inSelection({ calm: row.calm, kind: row.kind }) ? 1 : 0]] : [];
  });

  // The photo the mosaic is made of: the cover first, then the photos where their face is biggest,
  // each with where the face is, so the page is cut around it.
  const subject = settings.subjectPersonId;
  const faceRows = subject
    ? await db
        .select({ id: memories.id, full: memories.fullPath, best: memories.bestPath, thumb: memories.thumbPath, box: faces.box })
        .from(faces)
        .innerJoin(memories, eq(memories.id, faces.memoryId))
        .where(and(eq(faces.personId, subject), eq(memories.kind, "photo"), isNotNull(memories.fullPath), seen))
        .orderBy(desc(sql`(${faces.box}->>'w')::float * (${faces.box}->>'h')::float`))
        .limit(120)
    : [];
  const coverRows = settings.coverMemoryId
    ? await db
        .select({ id: memories.id, full: memories.fullPath, best: memories.bestPath, thumb: memories.thumbPath, kind: memories.kind })
        .from(memories)
        .where(and(inArray(memories.id, [settings.coverMemoryId]), seen))
    : [];
  const pickedRows = picked
    ? await db
        .select({ id: memories.id, full: memories.fullPath, best: memories.bestPath, thumb: memories.thumbPath })
        .from(memories)
        .where(and(eq(memories.id, picked), eq(memories.kind, "photo"), seen))
    : [];
  const pickedFace =
    pickedRows.length > 0 && subject
      ? await db
          .select({ box: faces.box })
          .from(faces)
          .where(and(eq(faces.memoryId, pickedRows[0].id), eq(faces.personId, subject)))
          .limit(1)
      : [];
  const photos: PosterPhoto[] = [];
  const add = (row: { id: string; full: string | null; best: string | null; thumb: string | null }, face: Box | null) => {
    if (photos.length >= 24 || photos.some((photo) => photo.id === row.id)) return;
    const src = mediaUrl(row.best ?? row.full);
    const thumb = mediaUrl(row.thumb);
    if (src && thumb) photos.push({ id: row.id, src, thumb, face });
  };
  if (pickedRows[0]) add(pickedRows[0], pickedFace[0]?.box ?? null);
  const cover = coverRows.find((row) => row.kind === "photo");
  if (cover) add(cover, faceRows.find((row) => row.id === cover.id)?.box ?? null);
  for (const row of faceRows) add(row, row.box);
  // Whoever sees neither (only the selection, say): the newest photos they see.
  for (let i = rows.length - 1; i >= 0 && photos.length < 24; i--) if (rows[i].kind === "photo") add(rows[i], null);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-8">
      <header className="mb-8">
        <TitleRow title={t.poster.title} className="font-display text-5xl md:text-6xl" back={{ href: "/", label: t.common.back }} />
        <p className="mt-3 max-w-2xl text-soft">{t.poster.intro}</p>
      </header>
      <PosterMaker lang={lang} items={items} photos={photos} name={nameFor(settings, lang)} span={lifeSpan(settings.born, settings.died)} closed={reach.closed} />
    </div>
  );
}
