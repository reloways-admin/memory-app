import "server-only";
import type { Db } from "@/lib/db/client";
import { members } from "@/lib/db/schema";
import { faceUrl } from "@/lib/face";
import { cardPortrait } from "@/lib/member-face";
import type { ChatFaces } from "@/lib/thread";

/**
 * What the pictures beside chat messages are chosen from (lib/thread.ts senderFaces): the
 * remembered person's photo, the one chosen for invitations (its own square, at /p/<id>.jpg), and
 * every member's photo by name.
 */
export async function chatFaces(db: Db, settings: { invitePhoto: string | null } | null): Promise<ChatFaces> {
  const rows = await db.select({ name: members.name, photo: members.photo, picture: members.picture, portrait: cardPortrait }).from(members);
  const photoId = settings?.invitePhoto?.match(/^m\/([a-z0-9]{8,20})\/invite\.jpg$/)?.[1];
  return { own: photoId ? `/p/${photoId}.jpg` : null, members: rows.map((row) => ({ name: row.name, face: faceUrl(row) })) };
}
