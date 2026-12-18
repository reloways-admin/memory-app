import "server-only";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { isAdmin, type Viewer } from "@/lib/auth";
import type { Db } from "@/lib/db/client";
import { inbox, members, memories, momentInbox, people, settings, voiceInbox } from "@/lib/db/schema";
import { seesMemory, type Calm } from "@/lib/calm";
import { reachOf, visibleWhere } from "@/lib/calm-access";
import { getSettings } from "@/lib/memories";
import { askedAbout } from "@/lib/years";

/** A chat moment's messages that hold this file (lib/thread.ts: a photo's two sizes, a voice message). */
function threadHolds(column: typeof memories.thread | typeof momentInbox.thread, file: string) {
  return or(
    sql`${column} @> ${JSON.stringify([{ photo: { full: file } }])}::jsonb`,
    sql`${column} @> ${JSON.stringify([{ photo: { thumb: file } }])}::jsonb`,
    sql`${column} @> ${JSON.stringify([{ audio: { path: file } }])}::jsonb`,
  )!;
}

type Owner = { id: string; kind: string; authorId: string | null; hiddenAt: Date | null; onlyFor: string[] | null; calm: Calm | null };
const OWNER = { id: memories.id, kind: memories.kind, authorId: memories.authorId, hiddenAt: memories.hiddenAt, onlyFor: memories.onlyFor, calm: memories.calm };
type Place = Awaited<ReturnType<typeof getSettings>>;

/** Whether this viewer may open a file of these memories (lib/calm.ts: seesMemory). */
async function mayOpenOf(db: Db, viewer: Viewer, owners: Owner[], file: string, place: Place): Promise<boolean> {
  if (owners.length === 0) return false;
  // First what everyone signed in may see (their own, kept for them, in the selection): no more reads.
  if (owners.some((owner) => seesMemory({ id: viewer.id, admin: false, closed: true }, owner))) return true;
  // Hidden from the family (and not theirs, nor kept for them): hidden everywhere, also inside a chat moment.
  if (owners.some((owner) => owner.hiddenAt)) return false;
  // The place's cover photo is on everyone's home page.
  if (owners.some((owner) => owner.id === place?.coverMemoryId)) return true;
  const reach = await reachOf(db, place, viewer);
  if (!reach.closed) return true;
  // Someone who sees only the selection: a photo they are asked the year of (/years, lib/years.ts),
  // unless it is personal or kept for a few.
  const asked = owners.filter((owner) => !owner.onlyFor && owner.calm !== "personal").map((owner) => owner.id);
  if (await askedAbout(db, viewer.id, asked)) return true;
  // Someone who sees only the selection: a photo that a chat moment of the selection shows (lib/thread.ts photo.memoryId).
  const chat = await db
    .select({ id: memories.id })
    .from(memories)
    .where(and(eq(memories.kind, "chat"), visibleWhere(reach), threadHolds(memories.thread, file)))
    .limit(1);
  return chat.length > 0;
}

/**
 * Whether this member may open a stored file (app/media/[...path]): only what they may see.
 * - A memory's files, and a chat moment's: by the memory's own rule (lib/calm.ts: seesMemory), so a
 *   photo kept out of the selection or hidden from the family does not open for someone who may not
 *   see it, even with its address. A hidden photo stays hidden inside a chat moment too; a photo
 *   outside the selection opens for the family when a chat moment of the selection shows it.
 * - The place's cover photo, shown on everyone's home page; the photo chosen for invitations;
 *   members' own photos (beside their comments): every member.
 * - What waits in "To review" (photos, voice messages, chat moments): whoever brought it.
 * An admin opens everything. Anything else is not found. Each file lives in its owner's folder
 * (m/<id>/…), so most take one look by id.
 */
export async function mayOpen(db: Db, viewer: Viewer, file: string): Promise<boolean> {
  if (isAdmin(viewer)) return true;
  const name = file.slice(file.lastIndexOf("/") + 1);
  if (name === "face.jpg") return (await db.select({ id: members.id }).from(members).where(eq(members.photo, file)).limit(1)).length > 0;
  if (name === "invite.jpg") return (await getSettings(db))?.invitePhoto === file;
  // A person's picture (lib/portrait.ts) opens for whoever may see the photo it was cut from.
  if (name.startsWith("portrait-")) {
    const from = (await db.select({ memoryId: people.portraitFrom }).from(people).where(eq(people.portrait, file)).limit(1))[0]?.memoryId;
    const source = from ? (await db.select({ thumb: memories.thumbPath }).from(memories).where(eq(memories.id, from)).limit(1))[0]?.thumb : null;
    return source ? mayOpen(db, viewer, source) : false;
  }

  const folder = file.split("/")[1];
  const [own, place] = await Promise.all([
    db
      .select({
        ...OWNER,
        full: memories.fullPath,
        thumb: memories.thumbPath,
        best: memories.bestPath,
        clip: memories.clipPath,
        video: memories.videoPath,
        audio: memories.audioPath,
        holds: sql<boolean>`(${memories.kind} = 'chat' and ${threadHolds(memories.thread, file)})`,
      })
      .from(memories)
      .where(eq(memories.id, folder))
      .limit(1),
    getSettings(db),
  ]);
  const memory = own[0];
  if (memory && ([memory.full, memory.thumb, memory.best, memory.clip, memory.video, memory.audio].includes(file) || memory.holds)) return mayOpenOf(db, viewer, [memory], file, place);

  // Still waiting in "To review": only its bringer.
  const [photo, voice, moment] = await Promise.all([
    db
      .select({ id: inbox.id })
      .from(inbox)
      .where(and(eq(inbox.id, folder), eq(inbox.ownerId, viewer.id), or(eq(inbox.fullPath, file), eq(inbox.thumbPath, file), eq(inbox.bestPath, file), eq(inbox.clipPath, file), eq(inbox.videoPath, file))))
      .limit(1),
    db.select({ id: voiceInbox.id }).from(voiceInbox).where(and(eq(voiceInbox.id, folder), eq(voiceInbox.ownerId, viewer.id), eq(voiceInbox.audioPath, file))).limit(1),
    db.select({ id: momentInbox.id }).from(momentInbox).where(and(eq(momentInbox.id, folder), eq(momentInbox.ownerId, viewer.id), threadHolds(momentInbox.thread, file))).limit(1),
  ]);
  if (photo.length + voice.length + moment.length > 0) return true;

  // A file outside its memory's own folder (none is made so now): the long way round.
  const others = await db
    .select(OWNER)
    .from(memories)
    .where(or(eq(memories.fullPath, file), eq(memories.thumbPath, file), eq(memories.bestPath, file), eq(memories.clipPath, file), eq(memories.videoPath, file), eq(memories.audioPath, file)))
    .limit(20);
  return mayOpenOf(db, viewer, others, file, place);
}

/**
 * Whether nothing uses these ids yet: no memory, nothing waiting in "To review", no member's or
 * invitation photo in that folder. An upload's folder (m/<id>/) must be its own, so nobody can
 * point a new memory or waiting item at someone else's files, to open or delete them.
 */
export async function freshIds(db: Db, ids: string[]): Promise<boolean> {
  const list = [...new Set(ids)];
  if (list.length === 0) return true;
  const [memory, photo, voice, moment, face, invite] = await Promise.all([
    db.select({ id: memories.id }).from(memories).where(inArray(memories.id, list)).limit(1),
    db.select({ id: inbox.id }).from(inbox).where(inArray(inbox.id, list)).limit(1),
    db.select({ id: voiceInbox.id }).from(voiceInbox).where(inArray(voiceInbox.id, list)).limit(1),
    db.select({ id: momentInbox.id }).from(momentInbox).where(inArray(momentInbox.id, list)).limit(1),
    db.select({ id: members.id }).from(members).where(inArray(members.photo, list.map((id) => `m/${id}/face.jpg`))).limit(1),
    db.select({ id: settings.id }).from(settings).where(inArray(settings.invitePhoto, list.map((id) => `m/${id}/invite.jpg`))).limit(1),
  ]);
  return memory.length + photo.length + voice.length + moment.length + face.length + invite.length === 0;
}

/**
 * Whether a browser may upload to this path (app/api/upload): only into a folder nothing uses
 * yet (freshIds), so nobody puts a file next to someone else's memory, member photo or invitation.
 */
export async function freshUploadPath(db: Db, file: string): Promise<boolean> {
  const id = file.match(/^m\/([a-z0-9]{8,20})\//)?.[1];
  return !!id && (await freshIds(db, [id]));
}
