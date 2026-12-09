import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { currentMember } from "@/lib/auth";
import { reachOf, visibleWhere } from "@/lib/calm-access";
import { getDb } from "@/lib/db/client";
import { memories } from "@/lib/db/schema";
import { getSettings, SHOWN } from "@/lib/memories";
import { mediaUrl } from "@/lib/page";

/**
 * Every photo the viewer sees, to choose the mosaic's photo from (components/poster/PosterMaker.tsx
 * PhotoPicker): newest first, each with its small photo and year. Asked for only when the picker
 * opens, so the printed page itself stays light. Photos only: a video's frame is too small to be
 * the big picture.
 */
export async function GET() {
  const viewer = await currentMember();
  if (!viewer) return new Response("Not found", { status: 404 });
  const db = await getDb();
  const reach = await reachOf(db, await getSettings(db), viewer);
  const rows = await db
    .select({ id: memories.id, thumb: memories.thumbPath, year: memories.year })
    .from(memories)
    .where(and(visibleWhere(reach), SHOWN, eq(memories.kind, "photo"), isNotNull(memories.fullPath), isNotNull(memories.thumbPath)))
    .orderBy(sql`${memories.year} desc nulls last`, sql`${memories.month} desc nulls last`, sql`${memories.day} desc nulls last`, sql`${memories.takenAt} desc nulls last`, desc(memories.createdAt));
  const photos = rows.flatMap((row) => {
    const thumb = mediaUrl(row.thumb);
    return thumb ? [[row.id, thumb, row.year] as const] : [];
  });
  return Response.json({ photos }, { headers: { "Cache-Control": "private, no-store" } });
}
