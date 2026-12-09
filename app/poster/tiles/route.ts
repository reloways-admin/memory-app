import sharp from "sharp";
import { and, inArray } from "drizzle-orm";
import { currentMember } from "@/lib/auth";
import { reachOf, visibleWhere } from "@/lib/calm-access";
import { getDb } from "@/lib/db/client";
import { memories } from "@/lib/db/schema";
import { getSettings, SHOWN } from "@/lib/memories";
import { sheetCols, sheetCount } from "@/lib/poster";
import { readMedia } from "@/lib/storage";

const ID = /^[a-z0-9]{8,20}$/;
const SIDE_BY_SIDE = 12;

async function bytesOf(file: string): Promise<Buffer | null> {
  const media = await readMedia(file).catch(() => null);
  if (!media || media === "unsatisfiable") return null;
  if (Buffer.isBuffer(media.body)) return media.body;
  return Buffer.from(await new Response(media.body as BodyInit).arrayBuffer());
}

/**
 * One sheet of small square tiles for the printed page (app/poster): the small photos of the
 * memories asked for, in the order asked, each cut square to `size` pixels, row after row
 * (lib/poster.ts sheetCols). One answer for up to 150 photos instead of 150, and much smaller.
 * Only photos the viewer may see (lib/calm-access.ts visibleWhere); one that can't be read stays an
 * empty square.
 */
export async function GET(request: Request) {
  const viewer = await currentMember();
  if (!viewer) return new Response("Not found", { status: 404 });
  const url = new URL(request.url);
  const size = Math.round(Number(url.searchParams.get("size")));
  const ids = (url.searchParams.get("ids") ?? "").split(",").filter((id) => ID.test(id));
  if (!(size >= 16 && size <= 320) || ids.length === 0 || ids.length > sheetCount(size)) return new Response("Bad request", { status: 400 });
  const db = await getDb();
  const reach = await reachOf(db, await getSettings(db), viewer);
  const rows = await db
    .select({ id: memories.id, thumb: memories.thumbPath })
    .from(memories)
    .where(and(inArray(memories.id, ids), visibleWhere(reach), SHOWN));
  const thumbs = new Map(rows.map((row) => [row.id, row.thumb]));
  const cols = Math.min(ids.length, sheetCols(size));
  const tiles: (Buffer | null)[] = new Array(ids.length).fill(null);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(SIDE_BY_SIDE, ids.length) }, async () => {
      while (next < ids.length) {
        const index = next++;
        const thumb = thumbs.get(ids[index]);
        if (!thumb) continue;
        const bytes = await bytesOf(thumb);
        if (!bytes) continue;
        tiles[index] = await sharp(bytes).rotate().resize(size, size, { fit: "cover" }).toBuffer().catch(() => null);
      }
    }),
  );
  const sheet = await sharp({ create: { width: cols * size, height: Math.ceil(ids.length / cols) * size, channels: 3, background: "#e9e4da" } })
    .composite(tiles.flatMap((tile, index) => (tile ? [{ input: tile, left: (index % cols) * size, top: Math.floor(index / cols) * size }] : [])))
    .jpeg({ quality: 84 })
    .toBuffer();
  return new Response(new Uint8Array(sheet), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" },
  });
}
