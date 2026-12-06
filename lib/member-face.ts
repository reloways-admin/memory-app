import { eq, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { members, people } from "@/lib/db/schema";
import { faceUrl } from "@/lib/face";

/** In a query on members: the close-up of the member's own card on the People page, if it has one (lib/face.ts). */
export const cardPortrait = sql<string | null>`(select ${people.portrait} from ${people} where ${people.id} = ${members.personId})`;

/** The picture of the member on this device (the header, their settings, writing): as faceUrl, with their card's close-up last. */
export async function viewerFace(db: Db, viewer: { id: string; photo: string | null; picture: string | null }): Promise<string | null> {
  const own = faceUrl(viewer);
  if (own) return own;
  const row = (await db.select({ portrait: cardPortrait }).from(members).where(eq(members.id, viewer.id)).limit(1))[0];
  return faceUrl({ ...viewer, portrait: row?.portrait ?? null });
}
