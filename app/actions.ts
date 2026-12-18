"use server";
import { isSubjectCard, nameFromSubjectCard, nameSubjectCard } from "@/lib/subject-name";
import { mayTouch, reachOf, requireArchive } from "@/lib/calm-access";
import { freshIds } from "@/lib/media-access";
import { dropWaiting, findableOf, keepWaiting } from "@/lib/face-look";
import { animalsBack, keptOnPhoto, leftPhoto, notInByHand } from "@/lib/face-fix";
import { animalOf } from "@/lib/find-words";
import { mergePeople } from "@/lib/people-merge";
import { choosePortraitPhoto, portraitBackToSite } from "@/lib/portrait";
import { focusOf } from "@/lib/cover-focus";
import { isDoorMember, isPublicDemo } from "@/lib/demo";

import { and, eq, gt, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  endSession,
  isAdmin,
  makeInvite,
  memberForInvite,
  requireAdmin,
  REQUEST_COOKIE,
  requireMember,
  startSession,
  type Viewer,
} from "@/lib/auth";
import { after } from "next/server";
import { getDb, type Db } from "@/lib/db/client";
import {
  accessRequests,
  commentHearts,
  comments,
  eventTitles,
  faces,
  hearts,
  inbox,
  loginTokens,
  noteCommentHearts,
  noteComments,
  noteHearts,
  notes,
  members,
  memories,
  memoryPeople,
  people,
  peopleNotIn,
  places,
  sessions,
  settings,
  slideshowItems,
  slideshows,
  slideshowPeople,
} from "@/lib/db/schema";
import { dateValue, parseDate, type Lang } from "@/lib/dates";
import { hashToken, newId, newToken } from "@/lib/ids";
import { isLang, LANGS } from "@/lib/i18n/messages";
import { DEFAULT_LANG, LANG_COOKIE } from "@/lib/i18n";
import { deleteMedia, isAudioPath, isBestPath, isSafeMediaPath, readMedia, saveMedia, storageMode } from "@/lib/storage";
import { AUDIO_EXTS, audioPathFor, cleanPeaks, type AudioExt } from "@/lib/audio";
import { threadFiles } from "@/lib/thread";
import { dayOf, fetchAlbum, isGoogleAlbumUrl, isGoogleImageUrl, sized } from "@/lib/import/google-album";
import { parseVideoUrl } from "@/lib/video";
import { getShow, showAccess, slideCandidates } from "@/lib/slideshows";
import { getMemory, getSettings, loadCards, SHOWN, type MemoryCard } from "@/lib/memories";
import { buildCorpus } from "@/lib/corpus";
import { AiError, aiEnabled, askMemories, fakeAi, fillForShow, nameEvents, suggestForPhotos, suggestForShow, translateBatch, type PhotoSuggestion, type ShowIdeas, type ShowMemory } from "@/lib/ai";
import { photoScore, spreadOverYears } from "@/lib/show-fill";
import { memoryRefs, personRefs, placeRefs, readableRefs, TEXT_KINDS, translateMissing, type TextRef } from "@/lib/translate";
import { spotSchema, type Spot } from "@/lib/geo-shape";
import { spotsLater } from "@/lib/geo";
import { findPlace } from "@/lib/import/places";
import { namesLater, translateLater } from "@/lib/translate-run";
import { cleanName, renameMemberRow } from "@/lib/member-name";
import { dateMoved } from "@/lib/year-by";
import { seesNote } from "@/lib/note-replies";
import { alertLater } from "@/lib/alerts";
import { nameFor } from "@/lib/names";
import { calmForShare, type Calm, type Where } from "@/lib/calm";
import { cardForInvitee, isUnclaimed } from "@/lib/my-card";
import { appUrl } from "@/lib/google";
import { emailSignInAvailable, mailConfig, sendHtml, sendInvitation, sendSignInLink } from "@/lib/mail";
import { issueLoginLink } from "@/lib/login-link";
import { allowRequest, pendingRequest, senderOf } from "@/lib/request-guard";
import { siteUrl } from "@/lib/news";
import { sendReplyEmails } from "@/lib/reply-send";

function refresh() {
  revalidatePath("/", "layout");
}

const text = (max: number) => z.string().trim().max(max);
const emailSchema = z.string().trim().toLowerCase().email().max(200);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((value) => value || null);

// ---------------------------------------------------------------------------------------------
// Language and sign-in

export async function setLanguage(lang: string): Promise<void> {
  if (!isLang(lang)) return;
  (await cookies()).set(LANG_COOKIE, lang, { path: "/", maxAge: 365 * 24 * 60 * 60, sameSite: "lax" });
  const viewer = await (await import("@/lib/auth")).currentMember();
  // In the public demo many visitors share one member: the language stays on the device (lib/demo.ts).
  if (viewer && !isPublicDemo()) {
    const db = await getDb();
    await db.update(members).set({ lang }).where(eq(members.id, viewer.id));
  }
  refresh();
}

export async function signOut(): Promise<void> {
  await endSession();
  redirect("/signin");
}

export async function enterWithInvite(formData: FormData): Promise<void> {
  const token = String(formData.get("token") ?? "");
  const db = await getDb();
  const member = await memberForInvite(db, token);
  if (!member) redirect(`/join/${encodeURIComponent(token)}?invalid=1`);
  await startSession(db, member.id, (await headers()).get("user-agent"));
  redirect("/");
}

/** The first visit: makes the place and its owner. Locally no code is needed; online SETUP_SECRET. */
export async function setupPlace(
  _: unknown,
  formData: FormData,
): Promise<{ error: "secret" | "already" | "missing" | "email" } | void> {
  // The public demo sets itself up (lib/demo-reset.ts): nobody makes themselves its owner.
  if (isPublicDemo()) return { error: "already" };
  const db = await getDb();
  const existing = await db.select({ id: members.id }).from(members).limit(1);
  if (existing.length > 0) return { error: "already" };
  const secret = process.env.SETUP_SECRET;
  if (secret || process.env.VERCEL) {
    // Spaces around a pasted code don't count.
    if (!secret || String(formData.get("secret") ?? "").trim() !== secret.trim()) return { error: "secret" };
  }
  const parsed = z
    .object({
      yourName: text(80).min(1),
      theirName: text(80).min(1),
      name_he: optionalText(80),
      name_de: optionalText(80),
      name_en: optionalText(80),
      born: optionalText(20),
      died: optionalText(20),
      about: optionalText(4000),
      email: optionalText(200),
      founderPublic: z.literal("on").optional(),
      lang: z.enum(["he", "de", "en"]),
    })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "missing" };
  const { yourName, theirName, born, died, about, lang } = parsed.data;
  let email: string | null = null;
  if (parsed.data.email) {
    const address = emailSchema.safeParse(parsed.data.email);
    if (!address.success) return { error: "email" };
    email = address.data;
  }
  // The main language's name is the one asked first; the others only when written.
  const names: Partial<Record<Lang, string>> = {};
  for (const code of ["he", "de", "en"] as const) {
    const value = code === lang ? theirName : parsed.data[`name_${code}`];
    if (value) names[code] = value;
  }
  const place = { name: theirName, names, born, died, about, defaultLang: lang, founderPublic: parsed.data.founderPublic === "on" };
  const ownerId = newId();
  await db.insert(members).values({ id: ownerId, name: yourName, role: "owner", lang, email });
  await db.insert(settings).values({ id: 1, ...place }).onConflictDoUpdate({ target: settings.id, set: place });
  await startSession(db, ownerId, (await headers()).get("user-agent"));
  redirect("/?welcome=1");
}

/** The owner shows or hides "Set up by <owner>" on the entry page (also chosen on setup). */
export async function setFounderPublic(on: boolean): Promise<void> {
  const viewer = await requireArchive();
  if (viewer.role !== "owner") return;
  const db = await getDb();
  await db.update(settings).set({ founderPublic: !!on, updatedAt: new Date() }).where(eq(settings.id, 1));
  refresh();
}

/** The owner or an admin hides the First steps list on the home page. */
export async function dismissOnboarding(): Promise<void> {
  await requireAdmin();
  const db = await getDb();
  await db.update(settings).set({ onboardingDismissed: true, updatedAt: new Date() }).where(eq(settings.id, 1));
  refresh();
}

// ---------------------------------------------------------------------------------------------
// Adding memories

/** Ids and file paths for photos about to be uploaded. */
export async function prepareUploads(n: number): Promise<{ id: string; full: string; thumb: string }[]> {
  await requireMember();
  if (isPublicDemo()) return []; // The public demo takes no uploads (lib/demo.ts).
  const total = Math.max(0, Math.min(50, Math.floor(n)));
  return Array.from({ length: total }, () => {
    const id = newId();
    return { id, full: `m/${id}/full.jpg`, thumb: `m/${id}/thumb.jpg` };
  });
}

export async function uploadMode(): Promise<"blob" | "local"> {
  await requireMember();
  return storageMode();
}

const dateInput = z.object({
  date: z.string().trim().max(12).optional().nullable(),
  approx: z.boolean().optional(),
});

const photoItem = dateInput.extend({
  id: z.string().regex(/^[a-z0-9]{8,20}$/),
  fullPath: z.string(),
  thumbPath: z.string(),
  /** The photo in high quality, for downloading (m/<id>/best.jpg), when one was kept. */
  bestPath: z.string().max(200).nullable().optional(),
  width: z.number().int().positive().max(20000),
  height: z.number().int().positive().max(20000),
  bytes: z.number().int().nonnegative().max(80_000_000),
  takenAt: z.string().max(30).optional().nullable(),
  lat: z.number().min(-90).max(90).optional().nullable(),
  lng: z.number().min(-180).max(180).optional().nullable(),
  text: text(4000).default(""),
  tags: z.array(text(40)).max(12).default([]),
  aiNote: optionalText(1000),
  phash: z.string().regex(/^[0-9a-f]{16}$/).optional().nullable(),
  /** Who is in this photo, when chosen photo by photo (else the people chosen for all: personIds). */
  people: z.array(z.string().max(20)).max(50).optional(),
  /** What was said about the faces found on it while it was being added (lib/face-look.ts). */
  faces: z
    .array(z.object({ id: z.string().regex(/^[a-z0-9]{8,20}$/), personId: z.string().regex(/^[a-z0-9]{8,20}$/), how: z.enum(["sure", "yes", "no"]), addedWho: z.boolean() }))
    .max(80)
    .optional(),
});

const shared = z.object({
  personIds: z.array(z.string().max(20)).max(50).default([]),
  placeId: z.string().max(20).optional().nullable(),
  /** A place by name (typed, or a real place's town) when no album place was chosen by id. */
  placeName: z.string().max(120).optional().nullable(),
  /** The exact place, chosen in the place search (components/PlaceField.tsx). */
  spot: spotSchema.nullable().optional(),
  /** Shared for everyone (the selection) or personal (the personal area), when the place has the selection on (lib/calm.ts). */
  where: z.enum(["all", "personal"]).optional(),
});

/** What sharing "for everyone" or "personal" sets, only while the place has the selection on (lib/calm.ts: calmForShare). */
async function shareCalm(db: Db, where: Where | undefined, kind: string, viewer: Viewer): Promise<{ calm?: Calm }> {
  if (!where) return {};
  const row = await getSettings(db);
  if (!row?.calmOn) return {};
  return { calm: calmForShare(where, kind, isAdmin(viewer)) };
}

/**
 * The people that still exist, and the album place: the one chosen, else the place of that name
 * (in any language), else a new place there. The same everywhere something is added or changed.
 */
async function knownIds(
  db: Db,
  personIds: string[],
  placeId: string | null | undefined,
  more?: { placeName?: string | null; spot?: Spot | null; viewerId: string },
) {
  const validPeople = personIds.length
    ? (await db.select({ id: people.id }).from(people).where(inArray(people.id, personIds))).map((row) => row.id)
    : [];
  let validPlace = placeId
    ? ((await db.select({ id: places.id }).from(places).where(eq(places.id, placeId)).limit(1))[0]?.id ?? null)
    : null;
  const name = (more?.placeName ?? more?.spot?.city ?? more?.spot?.name ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!validPlace && more && name) {
    const all = await db.select({ id: places.id, name: places.name, names: places.names }).from(places).limit(1000);
    validPlace = findPlace(name, all)?.id ?? null;
    if (!validPlace) {
      validPlace = newId();
      await db.insert(places).values({ id: validPlace, name, lat: more.spot?.lat ?? null, lng: more.spot?.lng ?? null, createdBy: more.viewerId });
      namesLater(more.viewerId);
    }
  }
  return { validPeople, validPlace };
}

function cameraTime(value: string | null | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return null;
  const date = new Date(`${value}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function createPhotoMemories(input: unknown): Promise<{ ok: true; count: number } | { ok: false }> {
  const viewer = await requireMember();
  if (isPublicDemo()) return { ok: false }; // The public demo takes no uploads (lib/demo.ts).
  const parsed = z.object({ items: z.array(photoItem).min(1).max(50) }).and(shared).safeParse(input);
  if (!parsed.success) return { ok: false };
  const { items, personIds, placeId, placeName, spot, where } = parsed.data;
  for (const item of items) {
    if (!isSafeMediaPath(item.fullPath) || !isSafeMediaPath(item.thumbPath)) return { ok: false };
    if (item.fullPath !== `m/${item.id}/full.jpg` || item.thumbPath !== `m/${item.id}/thumb.jpg`) return { ok: false };
    if (item.bestPath && !isBestPath(item.bestPath, item.id)) return { ok: false };
  }
  const db = await getDb();
  // Saved already by this member on an earlier try whose answer never came (the photos go up once,
  // components/add/PhotoUploader.tsx): those are left as they are, and the rest saved.
  const saved = new Set(
    (await db.select({ id: memories.id, fullPath: memories.fullPath }).from(memories).where(and(inArray(memories.id, items.map((item) => item.id)), eq(memories.authorId, viewer.id))))
      .filter((row) => row.fullPath === `m/${row.id}/full.jpg`)
      .map((row) => row.id),
  );
  const fresh = items.filter((item) => !saved.has(item.id));
  // Each in a folder of its own (prepareUploads): never another memory's or member's files.
  if (!(await freshIds(db, fresh.map((item) => item.id)))) return { ok: false };
  const { validPeople, validPlace } = await knownIds(db, personIds, placeId, { placeName, spot, viewerId: viewer.id });
  const share = await shareCalm(db, where, "photo", viewer);
  const facesOn = !!(await getSettings(db))?.facesOn;
  for (const item of fresh) {
    const date = parseDate(item.date, item.approx);
    await db.insert(memories).values({
      ...share,
      id: item.id,
      kind: "photo",
      text: item.text,
      precision: date.precision,
      approx: date.approx,
      year: date.year,
      month: date.month,
      day: date.day,
      takenAt: cameraTime(item.takenAt),
      lat: item.lat ?? null,
      lng: item.lng ?? null,
      fullPath: item.fullPath,
      thumbPath: item.thumbPath,
      bestPath: item.bestPath ?? null,
      width: item.width,
      height: item.height,
      bytes: item.bytes,
      tags: item.tags,
      aiNote: item.aiNote,
      phash: item.phash ?? null,
      placeId: validPlace,
      spot: spot ?? null,
      authorId: viewer.id,
    });
    const who = item.people ? await peopleThatExist(db, item.people) : validPeople;
    if (who.length) {
      await db.insert(memoryPeople).values(who.map((personId) => ({ memoryId: item.id, personId })));
    }
    // Picked for this photo by itself (not "for all"): a member said they're in it, so it stays though
    // no face of theirs is found (lib/face-fix.ts: followFaces).
    await keptOnPhoto(db, item.id, who.filter((id) => !validPeople.includes(id)));
    // The faces found while it was being added become its faces, as answered (lib/face-look.ts).
    if (facesOn) await keepWaiting(db, item.id, viewer.id, item.faces ?? [], await findableOf(db, (item.faces ?? []).map((face) => face.personId)));
  }
  translateLater(fresh.flatMap((item) => memoryRefs(item.id)), viewer.id);
  // Photos with the camera's point and no chosen spot get their exact address in the background.
  spotsLater(fresh.map((item) => item.id));
  alertLater();
  refresh();
  return { ok: true, count: items.length };
}

/** The people of these ids that still exist. */
async function peopleThatExist(db: Db, ids: string[]): Promise<string[]> {
  const list = [...new Set(ids)];
  if (!list.length) return [];
  return (await db.select({ id: people.id }).from(people).where(inArray(people.id, list))).map((row) => row.id);
}

/**
 * Photos taken off the add page before they were saved: they went up already (to be looked at for
 * faces, lib/face-look.ts), so their files go, with what was found on them. Never a saved photo's.
 */
export async function dropUploads(ids: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  const parsed = z.array(z.string().regex(/^[a-z0-9]{8,20}$/)).max(50).safeParse(ids);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const gone: string[] = [];
  for (const id of parsed.data) {
    if (!(await freshIds(db, [id]))) continue;
    await deleteMedia([`m/${id}/full.jpg`, `m/${id}/thumb.jpg`, `m/${id}/best.jpg`]);
    gone.push(id);
  }
  await dropWaiting(db, gone, viewer.id);
  return { ok: true };
}

const storyOrVideo = dateInput.and(shared).and(
  z.object({
    kind: z.enum(["story", "video"]),
    title: optionalText(200),
    text: text(20000).default(""),
    videoUrl: optionalText(500),
  }),
);

export async function createStoryOrVideo(input: unknown): Promise<{ ok: true; id: string } | { ok: false; error: "video" | "empty" | "invalid" }> {
  const viewer = await requireMember();
  const parsed = storyOrVideo.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const data = parsed.data;
  let videoUrl: string | null = null;
  if (data.kind === "video") {
    // The public demo takes no videos either, not even links (lib/demo.ts).
    if (isPublicDemo()) return { ok: false, error: "video" };
    const link = parseVideoUrl(data.videoUrl);
    if (!link) return { ok: false, error: "video" };
    videoUrl = data.videoUrl;
  } else if (!data.text && !data.title) {
    return { ok: false, error: "empty" };
  }
  const db = await getDb();
  const { validPeople, validPlace } = await knownIds(db, data.personIds, data.placeId, { placeName: data.placeName, spot: data.spot, viewerId: viewer.id });
  const date = parseDate(data.date, data.approx);
  const id = newId();
  await db.insert(memories).values({
    ...(await shareCalm(db, data.where, data.kind, viewer)),
    id,
    kind: data.kind,
    title: data.title,
    text: data.text,
    precision: date.precision,
    approx: date.approx,
    year: date.year,
    month: date.month,
    day: date.day,
    videoUrl,
    placeId: validPlace,
    spot: data.spot ?? null,
    authorId: viewer.id,
  });
  if (validPeople.length) {
    await db.insert(memoryPeople).values(validPeople.map((personId) => ({ memoryId: id, personId })));
  }
  translateLater(memoryRefs(id), viewer.id);
  alertLater();
  refresh();
  return { ok: true, id };
}

/** Where a recording about to be uploaded will be kept: a new memory id and its path. */
export async function prepareRecording(ext: string): Promise<{ id: string; path: string } | null> {
  await requireMember();
  if (isPublicDemo()) return null; // The public demo takes no uploads (lib/demo.ts).
  if (!AUDIO_EXTS.includes(ext as AudioExt)) return null;
  const id = newId();
  return { id, path: audioPathFor(id, ext as AudioExt) };
}

const recording = dateInput.and(shared).and(
  z.object({
    id: z.string().regex(/^[a-z0-9]{8,20}$/),
    audioPath: z.string().max(80),
    ownVoice: z.boolean(),
    title: optionalText(200),
    text: text(20000).default(""),
    duration: z.number().nonnegative().max(24 * 3600).nullable().optional(),
    bytes: z.number().int().nonnegative().max(2_000_000_000).nullable().optional(),
    peaks: z.unknown().optional(),
    /** The time the file's name holds (a WhatsApp or Telegram voice message), to order a day's memories. */
    takenAt: z.string().max(30).optional().nullable(),
  }),
);

/**
 * A recording, already uploaded to m/<id>/audio.<ext>: in the remembered person's own voice, or
 * someone telling about them. It goes straight onto the timeline, like a story.
 */
export async function createRecording(input: unknown): Promise<{ ok: true; id: string } | { ok: false }> {
  const viewer = await requireMember();
  if (isPublicDemo()) return { ok: false }; // The public demo takes no uploads (lib/demo.ts).
  const parsed = recording.safeParse(input);
  if (!parsed.success) return { ok: false };
  const data = parsed.data;
  if (!isAudioPath(data.audioPath, data.id)) return { ok: false };
  const db = await getDb();
  // Its own folder (prepareRecording): never another memory's or waiting item's files.
  if (!(await freshIds(db, [data.id]))) return { ok: false };
  const { validPeople, validPlace } = await knownIds(db, data.personIds, data.placeId, { placeName: data.placeName, spot: data.spot, viewerId: viewer.id });
  const date = parseDate(data.date, data.approx);
  await db.insert(memories).values({
    ...(await shareCalm(db, data.where, "audio", viewer)),
    id: data.id,
    kind: "audio",
    title: data.title,
    text: data.text,
    precision: date.precision,
    approx: date.approx,
    year: date.year,
    month: date.month,
    day: date.day,
    takenAt: cameraTime(data.takenAt),
    audioPath: data.audioPath,
    duration: data.duration ?? null,
    bytes: data.bytes && data.bytes <= 2_147_483_647 ? data.bytes : null,
    peaks: cleanPeaks(data.peaks),
    ownVoice: data.ownVoice,
    placeId: validPlace,
    spot: data.spot ?? null,
    authorId: viewer.id,
  });
  if (validPeople.length) {
    await db.insert(memoryPeople).values(validPeople.map((personId) => ({ memoryId: data.id, personId })));
  }
  translateLater(memoryRefs(data.id), viewer.id);
  alertLater();
  refresh();
  return { ok: true, id: data.id };
}

/**
 * Writes down what is said in a recording (OpenAI, lib/ai/transcribe.ts): only by a button, only
 * for whoever added it and the admins, since it costs money.
 */
export async function transcribeMemory(id: string): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const viewer = await requireMember();
  const db = await getDb();
  const row = await editableMemory(db, viewer, id);
  if (!row?.audioPath) return { ok: false, error: "Not a recording." };
  try {
    const { transcribe } = await import("@/lib/ai/transcribe");
    const text = await transcribe(db, row.audioPath, viewer.id);
    await db.update(memories).set({ transcript: text, updatedAt: new Date() }).where(eq(memories.id, id));
    // Readable in every language, as the family's own words are (lib/translate-run.ts).
    translateLater([{ kind: "memory.transcript", id }], viewer.id);
    refresh();
    return { ok: true, text };
  } catch (error) {
    return { ok: false, error: error instanceof AiError ? error.message : "The recording could not be written down." };
  }
}

/** A transcript corrected by hand (or cleared). */
export async function saveTranscript(id: string, text: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  const parsed = z.string().max(50_000).safeParse(text);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  if (!(await editableMemory(db, viewer, id))) return { ok: false };
  await db.update(memories).set({ transcript: parsed.data.trim() || null, updatedAt: new Date() }).where(eq(memories.id, id));
  translateLater([{ kind: "memory.transcript", id }], viewer.id);
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Editing

async function editableMemory(db: Db, viewer: Viewer, id: string) {
  const rows = await db
    .select({ id: memories.id, authorId: memories.authorId, fullPath: memories.fullPath, thumbPath: memories.thumbPath, bestPath: memories.bestPath, clipPath: memories.clipPath, videoPath: memories.videoPath, audioPath: memories.audioPath, thread: memories.thread })
    .from(memories)
    .where(eq(memories.id, id))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  if (row.authorId !== viewer.id && !isAdmin(viewer)) return null;
  return row;
}

const memoryEdit = dateInput.and(shared).and(
  z.object({
    id: z.string().max(20),
    title: optionalText(200),
    text: text(20000).default(""),
    videoUrl: optionalText(500),
    tags: z.array(text(40)).max(12).default([]),
    /** A recording only: in the remembered person's own voice, or someone telling about them. */
    ownVoice: z.boolean().optional(),
    /** Who was in it when the edit form opened: anyone added since stays (a stale form takes off only what it showed). */
    peopleBefore: z.array(z.string().max(20)).max(200).optional(),
  }),
);

const memoryFill = z.object({
  id: z.string().regex(/^[a-z0-9]{8,20}$/),
  date: z.string().max(12).optional(),
  approx: z.boolean().optional(),
  placeId: z.string().max(40).nullable().optional(),
  placeName: text(120).nullable().optional(),
  spot: spotSchema.nullable().optional(),
});

/**
 * Anyone in the family may add what a memory is missing: a date when it has none (or only an
 * "around" year, a guess), a place when it has none. Old photos are often added by someone who
 * doesn't know, and found out about by someone else. Changing what is already there stays with
 * whoever added it and the admins (updateMemory).
 */
export async function fillMemory(input: unknown): Promise<{ ok: boolean; filled: ("date" | "place")[] }> {
  const viewer = await requireMember();
  const parsed = memoryFill.safeParse(input);
  if (!parsed.success) return { ok: false, filled: [] };
  const data = parsed.data;
  const db = await getDb();
  const row = (await db.select({ precision: memories.precision, approx: memories.approx, placeId: memories.placeId, spot: memories.spot }).from(memories).where(eq(memories.id, data.id)).limit(1))[0];
  if (!row || !(await mayTouch(db, viewer, data.id))) return { ok: false, filled: [] };
  const set: Partial<typeof memories.$inferInsert> = {};
  const filled: ("date" | "place")[] = [];
  if (data.date !== undefined && (row.precision === "none" || row.approx)) {
    const date = parseDate(data.date, data.approx);
    if (date.precision !== "none") {
      // Dated now: the AI's question about it is answered (app/date-guess-actions.ts).
      // A better date than "about": its own now, no longer a family member's answered year.
      Object.assign(set, { precision: date.precision, approx: date.approx, year: date.year, month: date.month, day: date.day, dateGuess: null, dateGuessWhy: null, yearBy: null });
      filled.push("date");
    }
  }
  if (!row.placeId && (data.placeId || data.placeName || data.spot)) {
    const { validPlace } = await knownIds(db, [], data.placeId ?? null, { placeName: data.placeName ?? null, spot: data.spot ?? null, viewerId: viewer.id });
    if (validPlace) {
      set.placeId = validPlace;
      if (data.spot && !row.spot) set.spot = data.spot;
      filled.push("place");
    }
  }
  if (!filled.length) return { ok: false, filled };
  await db.update(memories).set({ ...set, updatedAt: new Date() }).where(eq(memories.id, data.id));
  refresh();
  return { ok: true, filled };
}

/** Those of `personIds` without a face named on the photo leave its "Who's in it", remembered as not in it. Returns who left. */
async function offPhoto(db: Db, memoryId: string, personIds: string[]): Promise<string[]> {
  const named = new Set((await db.select({ id: faces.personId }).from(faces).where(and(eq(faces.memoryId, memoryId), isNotNull(faces.personId)))).map((row) => row.id));
  const gone = personIds.filter((id) => !named.has(id));
  if (!gone.length) return [];
  const rows = await db
    .delete(memoryPeople)
    .where(and(eq(memoryPeople.memoryId, memoryId), inArray(memoryPeople.personId, gone)))
    .returning({ id: memoryPeople.personId });
  await notInByHand(db, gone.map((personId) => ({ memoryId, personId })));
  return rows.map((row) => row.id);
}

const photoPeople = z.object({ memoryId: z.string().regex(/^[a-z0-9]{8,20}$/), personIds: z.array(z.string().regex(/^[a-z0-9]{8,20}$/)).min(1).max(50) });

/**
 * People in a photo's "Who's in it" whose face isn't on it, taken off (the photo's faces page, once
 * every face there is named: components/faces/PhotoFaces.tsx): by whoever may edit the photo. Never
 * someone whose face is named there; remembered as "not in this photo" (lib/find-person.ts).
 */
export async function removeFromPhoto(memoryId: unknown, personIds: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  const parsed = photoPeople.safeParse({ memoryId, personIds });
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  if (!(await editableMemory(db, viewer, parsed.data.memoryId))) return { ok: false };
  await offPhoto(db, parsed.data.memoryId, parsed.data.personIds);
  revalidatePath(`/m/${parsed.data.memoryId}`);
  refresh();
  return { ok: true };
}

/**
 * "Right, take them off" ("Who's in the photo?", components/faces/WhoQuestions.tsx), by whoever may
 * edit the photo: the people named on it without a face leave it. For an admin the names on its
 * faces count as checked too (as on "Faces to look at", where only admins check what the site
 * named, since checked faces teach the site). Returns who left, for undo (app/face-actions.ts:
 * putBackOnPhoto).
 */
export async function confirmPhotoFaces(memoryId: unknown, personIds: unknown): Promise<{ ok: boolean; gone: string[] }> {
  const viewer = await requireMember();
  const parsed = photoPeople.safeParse({ memoryId, personIds });
  if (!parsed.success) return { ok: false, gone: [] };
  const db = await getDb();
  if (!(await getSettings(db))?.facesOn || !(await editableMemory(db, viewer, parsed.data.memoryId))) return { ok: false, gone: [] };
  if (isAdmin(viewer)) await db.update(faces).set({ auto: false }).where(and(eq(faces.memoryId, parsed.data.memoryId), isNotNull(faces.personId), eq(faces.auto, true)));
  const gone = await offPhoto(db, parsed.data.memoryId, parsed.data.personIds);
  revalidatePath(`/m/${parsed.data.memoryId}`);
  revalidatePath("/people");
  return { ok: true, gone };
}

export async function updateMemory(input: unknown): Promise<{ ok: boolean; error?: "video" }> {
  const viewer = await requireMember();
  const parsed = memoryEdit.safeParse(input);
  if (!parsed.success) return { ok: false };
  const data = parsed.data;
  const db = await getDb();
  if (!(await editableMemory(db, viewer, data.id))) return { ok: false };
  if (data.videoUrl && !parseVideoUrl(data.videoUrl)) return { ok: false, error: "video" };
  const { validPeople, validPlace } = await knownIds(db, data.personIds, data.placeId, { placeName: data.placeName, spot: data.spot, viewerId: viewer.id });
  const date = parseDate(data.date, data.approx);
  // A date changed by hand is this person's now: a family member's answered year is no longer theirs (lib/year-by.ts).
  const was = (await db.select({ precision: memories.precision, approx: memories.approx, year: memories.year, month: memories.month, day: memories.day }).from(memories).where(eq(memories.id, data.id)).limit(1))[0];
  const moved = !was || dateMoved(was, date);
  await db
    .update(memories)
    .set({
      ...(moved ? { yearBy: null } : {}),
      title: data.title,
      text: data.text,
      precision: date.precision,
      approx: date.approx,
      year: date.year,
      month: date.month,
      day: date.day,
      videoUrl: data.videoUrl,
      tags: data.tags.filter(Boolean),
      placeId: validPlace,
      ...(data.spot !== undefined ? { spot: data.spot } : {}),
      ...(data.ownVoice !== undefined ? { ownVoice: data.ownVoice } : {}),
      updatedAt: new Date(),
    })
    .where(eq(memories.id, data.id));
  translateLater(memoryRefs(data.id), viewer.id);
  const before = new Set((await db.select({ id: memoryPeople.personId }).from(memoryPeople).where(eq(memoryPeople.memoryId, data.id))).map((row) => row.id));
  // Added since the form opened (named on a face meanwhile, by the site or someone else): they stay.
  const shown = data.peopleBefore ? new Set(data.peopleBefore) : before;
  const meanwhile = [...before].filter((id) => !shown.has(id) && !validPeople.includes(id));
  const now = [...validPeople, ...meanwhile];
  await db.delete(memoryPeople).where(eq(memoryPeople.memoryId, data.id));
  if (now.length) {
    await db.insert(memoryPeople).values(now.map((personId) => ({ memoryId: data.id, personId })));
  }
  // Added here by hand: they stay when "Who's in the photo" follows the faces (lib/face-fix.ts), and
  // whatever said they weren't in it is gone.
  const added = validPeople.filter((id) => !before.has(id));
  await keptOnPhoto(db, data.id, added);
  if (added.length) await db.delete(peopleNotIn).where(and(eq(peopleNotIn.memoryId, data.id), inArray(peopleNotIn.personId, added)));
  // Taken out here by hand: their names leave the photo's faces too, one list (lib/face-fix.ts: leftPhoto).
  await leftPhoto(db, data.id, [...before].filter((id) => !now.includes(id)));
  refresh();
  return { ok: true };
}

/**
 * Hides a memory from the family, or shows it again (whoever may change it: who added it, or an
 * admin). Nothing of it is lost, its hearts and comments neither: while hidden it is on no page
 * but its own and Mine › Hidden, and only for them (lib/memories.ts SHOWN).
 */
export async function setHidden(id: string, hide: boolean): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  if (typeof id !== "string" || typeof hide !== "boolean") return { ok: false };
  const db = await getDb();
  if (!(await editableMemory(db, viewer, id))) return { ok: false };
  await db
    .update(memories)
    .set(hide ? { hiddenAt: new Date(), hiddenBy: viewer.id } : { hiddenAt: null, hiddenBy: null })
    .where(eq(memories.id, id));
  refresh();
  return { ok: true };
}

/** Deletes a memory for good, with its files. From its page it goes home after; `stay` (the Hidden list) stays. */
export async function deleteMemory(id: string, stay = false): Promise<void> {
  const viewer = await requireMember();
  const db = await getDb();
  const row = await editableMemory(db, viewer, id);
  if (!row) return;
  await db.delete(memories).where(eq(memories.id, id));
  await db.update(settings).set({ coverMemoryId: null }).where(eq(settings.coverMemoryId, id));
  // The photo in invitations goes with the photo it was made from.
  const invite = (await db.select({ path: settings.invitePhoto, from: settings.invitePhotoFrom }).from(settings).limit(1))[0];
  if (invite?.from === id) {
    await db.update(settings).set({ invitePhoto: null, invitePhotoFrom: null }).where(eq(settings.id, 1));
    await deleteMedia([invite.path]);
  }
  await deleteMedia([row.fullPath, row.thumbPath, row.bestPath, row.clipPath, row.videoPath, row.audioPath, ...threadFiles(row.thread)]);
  refresh();
  if (stay === true) return;
  redirect("/");
}

export async function setCover(id: string): Promise<void> {
  await requireAdmin();
  const db = await getDb();
  // Another photo sits in its frame from the top middle again (lib/cover-focus.ts).
  await db.update(settings).set({ coverMemoryId: id, coverFocus: null, updatedAt: new Date() }).where(eq(settings.id, 1));
  refresh();
}

const focusSchema = z.object({ x: z.number().finite().min(0).max(100), y: z.number().finite().min(0).max(100) });

/** Where the main photo sits in its frame on the home page (admins, components/CoverPhoto.tsx); null: the top middle. */
export async function setCoverFocus(focus: { x: number; y: number } | null): Promise<{ ok: boolean }> {
  await requireAdmin();
  const parsed = focus === null ? null : focusSchema.safeParse(focus);
  if (parsed && !parsed.success) return { ok: false };
  const db = await getDb();
  await db
    .update(settings)
    .set({ coverFocus: parsed ? focusOf(parsed.data) : null, updatedAt: new Date() })
    .where(eq(settings.id, 1));
  refresh();
  return { ok: true };
}

/**
 * The photo at the top of invitation and sign-in emails (admins): a square copy of one of the
 * place's photos, cut in the browser (lib/square-jpeg.ts). Stored under a new address each time,
 * so an old email's photo stops opening when another is chosen.
 */
export async function setInvitePhoto(memoryId: string, form: FormData): Promise<{ ok: boolean }> {
  await requireAdmin();
  if (isPublicDemo()) return { ok: false }; // The public demo takes no uploads (lib/demo.ts).
  const file = form.get("photo");
  if (!(file instanceof File) || file.type !== "image/jpeg" || file.size === 0 || file.size > MAX_FACE_BYTES) return { ok: false };
  const body = await file.arrayBuffer();
  const head = new Uint8Array(body, 0, 3);
  if (head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff) return { ok: false };
  const db = await getDb();
  const source = await db.select({ id: memories.id }).from(memories).where(and(eq(memories.id, memoryId), eq(memories.kind, "photo"))).limit(1);
  if (!source[0]) return { ok: false };
  const path = `m/${newId(16)}/invite.jpg`;
  await saveMedia(path, body, "image/jpeg");
  const before = (await db.select({ path: settings.invitePhoto }).from(settings).limit(1))[0];
  await db.update(settings).set({ invitePhoto: path, invitePhotoFrom: memoryId, updatedAt: new Date() }).where(eq(settings.id, 1));
  await deleteMedia([before?.path ?? null]);
  refresh();
  return { ok: true };
}

/** No photo in the emails any more. */
export async function removeInvitePhoto(): Promise<{ ok: boolean }> {
  await requireAdmin();
  const db = await getDb();
  const before = (await db.select({ path: settings.invitePhoto }).from(settings).limit(1))[0];
  await db.update(settings).set({ invitePhoto: null, invitePhotoFrom: null, updatedAt: new Date() }).where(eq(settings.id, 1));
  await deleteMedia([before?.path ?? null]);
  refresh();
  return { ok: true };
}

/**
 * Who the family can write to for help (admins): a name and a WhatsApp number with its country
 * code. Kept as digits only; both empty takes the help button away.
 */
export async function setHelper(input: { name: string; phone: string }): Promise<{ ok: boolean; error?: "phone" | "name" }> {
  await requireAdmin();
  const name = String(input?.name ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  const raw = String(input?.phone ?? "").trim();
  const digits = raw.replace(/[\s\-().]/g, "").replace(/^\+/, "").replace(/^00/, "");
  if (raw && !/^[1-9]\d{7,14}$/.test(digits)) return { ok: false, error: "phone" };
  // The button says whom to write to, so a number needs a name.
  if (raw && !name) return { ok: false, error: "name" };
  const db = await getDb();
  await db
    .update(settings)
    .set({ helperName: raw ? name || null : null, helperPhone: raw ? digits : null, updatedAt: new Date() })
    .where(eq(settings.id, 1));
  refresh();
  return { ok: true };
}

/** The address of the photo in emails, or null when none is chosen. */
async function invitePhotoUrl(row: { invitePhoto: string | null } | null | undefined): Promise<string | null> {
  return invitePhotoAt(await appUrl(), row);
}

/** The same, from an address known already (inside after(), where the request is gone). */
function invitePhotoAt(base: string, row: { invitePhoto: string | null } | null | undefined): string | null {
  const id = row?.invitePhoto?.match(/^m\/([a-z0-9]{8,20})\/invite\.jpg$/)?.[1];
  return id ? `${base}/p/${id}.jpg` : null;
}

// ---------------------------------------------------------------------------------------------
// Comments and hearts

/** A comment: for everyone who sees the memory, or personal (only in the personal area: lib/calm.ts). */
export async function addComment(memoryId: string, body: string, personal: unknown = false): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  const value = typeof body === "string" ? body.trim().slice(0, 4000) : "";
  if (!value) return { ok: false };
  const db = await getDb();
  // Only on what they may see (lib/calm.ts: seesMemory).
  if (!(await mayTouch(db, viewer, memoryId))) return { ok: false };
  const id = newId();
  await db.insert(comments).values({ id, memoryId, memberId: viewer.id, text: value, personal: personal === true });
  translateLater([{ kind: "comment", id }], viewer.id);
  replyMailLater("memory", id);
  refresh();
  return { ok: true };
}

export async function deleteComment(id: string): Promise<void> {
  const viewer = await requireMember();
  const db = await getDb();
  const rows = await db.select({ memberId: comments.memberId }).from(comments).where(eq(comments.id, id)).limit(1);
  if (!rows[0] || (rows[0].memberId !== viewer.id && !isAdmin(viewer))) return;
  await db.delete(comments).where(eq(comments.id, id));
  refresh();
}

/** Its writer changes a comment: it then says "edited", and its translations are made again. */
export async function editComment(id: string, body: string): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  const value = body.trim().slice(0, 4000);
  if (!value) return { ok: false };
  const db = await getDb();
  const rows = await db.select({ memberId: comments.memberId, text: comments.text }).from(comments).where(eq(comments.id, id)).limit(1);
  if (!rows[0] || rows[0].memberId !== viewer.id) return { ok: false };
  if (rows[0].text === value) return { ok: true };
  await db.update(comments).set({ text: value, editedAt: new Date() }).where(eq(comments.id, id));
  translateLater([{ kind: "comment", id }], viewer.id);
  refresh();
  return { ok: true };
}

export async function toggleHeart(memoryId: string): Promise<{ hearted: boolean }> {
  const viewer = await requireMember();
  const db = await getDb();
  // Only on what they may see (lib/calm.ts: seesMemory).
  if (!(await mayTouch(db, viewer, memoryId))) return { hearted: false };
  const where = and(eq(hearts.memoryId, memoryId), eq(hearts.memberId, viewer.id));
  const existing = await db.select({ id: hearts.memoryId }).from(hearts).where(where).limit(1);
  if (existing[0]) {
    await db.delete(hearts).where(where);
    refresh();
    return { hearted: false };
  }
  await db.insert(hearts).values({ memoryId, memberId: viewer.id }).onConflictDoNothing();
  refresh();
  return { hearted: true };
}

/**
 * A heart on a comment, or taken back: only on a comment they may read (its memory they may see;
 * a personal one only for its writer and those who see the personal area: lib/calm.ts).
 */
export async function toggleCommentHeart(commentId: unknown): Promise<{ hearted: boolean }> {
  const viewer = await requireMember();
  const parsed = z.string().min(1).max(64).safeParse(commentId);
  if (!parsed.success) return { hearted: false };
  const db = await getDb();
  const row = (await db.select({ memoryId: comments.memoryId, memberId: comments.memberId, personal: comments.personal }).from(comments).where(eq(comments.id, parsed.data)).limit(1))[0];
  if (!row || !(await mayTouch(db, viewer, row.memoryId))) return { hearted: false };
  if (row.personal && row.memberId !== viewer.id && (await reachOf(db, await getSettings(db), viewer)).closed) return { hearted: false };
  const where = and(eq(commentHearts.commentId, parsed.data), eq(commentHearts.memberId, viewer.id));
  const existing = await db.select({ id: commentHearts.commentId }).from(commentHearts).where(where).limit(1);
  if (existing[0]) {
    await db.delete(commentHearts).where(where);
    refresh();
    return { hearted: false };
  }
  await db.insert(commentHearts).values({ commentId: parsed.data, memberId: viewer.id }).onConflictDoNothing();
  refresh();
  return { hearted: true };
}

// ---------------------------------------------------------------------------------------------
// People and places (any member adds and edits; only admins remove)

/** Names in each language as typed in the editor (only sent when someone changed them there). */
const namesInput = z
  .object({ he: text(120), de: text(120), en: text(120) })
  .partial()
  .optional();

/**
 * After an edit: names typed by hand are kept as typed (empty ones left out). A new name with no
 * names typed starts over, so the AI writes it again in each language (namesLater).
 */
function namesAfterEdit(oldName: string, newName: string, typed: z.infer<typeof namesInput>): { names?: Partial<Record<Lang, string>> } {
  if (typed) return { names: Object.fromEntries(Object.entries(typed).filter(([, value]) => value?.trim())) };
  if (oldName !== newName) return { names: {} };
  return {};
}

export async function createPerson(name: string, relation?: string | null): Promise<{ id: string; name: string; existed?: boolean } | null> {
  const viewer = await requireMember();
  const clean = name.trim().slice(0, 80);
  if (!clean) return null;
  const db = await getDb();
  const same = await db
    .select({ id: people.id, name: people.name })
    .from(people)
    // The same name as written, or as it is written in another language (Lena, לנה).
    .where(sql`lower(${people.name}) = lower(${clean}) or exists (select 1 from jsonb_each_text(${people.names}) as n where lower(n.value) = lower(${clean}))`)
    .limit(1);
  if (same[0]) return { ...same[0], existed: true };
  const id = newId();
  await db.insert(people).values({ id, name: clean, relation: relation?.trim().slice(0, 120) || null, createdBy: viewer.id });
  namesLater(viewer.id);
  translateLater(personRefs(id), viewer.id);
  refresh();
  return { id, name: clean };
}

export async function updatePerson(input: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = z
    .object({ id: z.string().max(20), name: text(80).min(1), names: namesInput, relation: optionalText(120), about: optionalText(4000) })
    .safeParse(input);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const before = await db.select({ name: people.name, relation: people.relation }).from(people).where(eq(people.id, parsed.data.id)).limit(1);
  if (!before[0]) return { ok: false };
  // Who someone is (their place in the family tree) is theirs to say: only they, from their own
  // account, or an admin may change it. Anyone else's change of it is ignored.
  const own = (await db.select({ personId: members.personId }).from(members).where(eq(members.id, viewer.id)).limit(1))[0]?.personId === parsed.data.id;
  const relation = isAdmin(viewer) || own ? parsed.data.relation : before[0].relation;
  // The name of the person remembered is the place's name (lib/subject-name.ts): an admin's change
  // here changes it there too, and no one else changes it.
  const subject = await isSubjectCard(db, parsed.data.id);
  const named = subject && !isAdmin(viewer) ? {} : { name: parsed.data.name, ...namesAfterEdit(before[0].name, parsed.data.name, parsed.data.names) };
  await db
    .update(people)
    .set({ relation, about: parsed.data.about, ...named })
    .where(eq(people.id, parsed.data.id));
  if (subject && isAdmin(viewer)) {
    const card = (await db.select({ name: people.name, names: people.names }).from(people).where(eq(people.id, parsed.data.id)).limit(1))[0];
    if (card) await nameFromSubjectCard(db, card.name, card.names);
  }
  // Now said to be an animal: back on the photos the site took it off by itself (lib/face-fix.ts: animalsBack).
  if (animalOf(relation) && !animalOf(before[0].relation)) await animalsBack(db, parsed.data.id);
  namesLater(viewer.id);
  translateLater(personRefs(parsed.data.id), viewer.id);
  refresh();
  return { ok: true };
}

export async function deletePerson(id: string): Promise<void> {
  await requireAdmin();
  const db = await getDb();
  await db.delete(people).where(eq(people.id, id));
  refresh();
  redirect("/people");
}

/**
 * An admin makes two cards of one person one (lib/people-merge.ts): the card they are on stays,
 * and everything of the other comes to it.
 */
export async function mergePerson(keepId: unknown, goneId: unknown): Promise<{ ok: true } | { ok: false; reason?: "same" | "missing" | "two-members" }> {
  const viewer = await requireAdmin();
  const parsed = z.object({ keepId: z.string().regex(/^[a-z0-9]{8,20}$/), goneId: z.string().regex(/^[a-z0-9]{8,20}$/) }).safeParse({ keepId, goneId });
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const result = await mergePeople(db, parsed.data.keepId, parsed.data.goneId, viewer.id);
  if (result.ok) {
    revalidatePath(`/people/${parsed.data.keepId}`);
    refresh();
  }
  return result;
}

/**
 * Someone's picture picked by hand (lib/portrait.ts): one of the photos they are in, cut around
 * their face there when it is known, else from the middle; `memoryId` null hands it back to the
 * site's own pick. An admin, or the person themselves (their own card).
 */
export async function choosePortrait(personId: unknown, memoryId: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = z.object({ personId: z.string().regex(/^[a-z0-9]{8,20}$/), memoryId: z.string().regex(/^[a-z0-9]{8,20}$/).nullable() }).safeParse({ personId, memoryId: memoryId ?? null });
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const own = (await db.select({ personId: members.personId }).from(members).where(eq(members.id, viewer.id)).limit(1))[0]?.personId === parsed.data.personId;
  if (!own && !isAdmin(viewer)) return { ok: false };
  if (parsed.data.memoryId) {
    // Only a photo they are in, and that is shown.
    const theirs = await db
      .select({ id: memories.id })
      .from(memoryPeople)
      .innerJoin(memories, eq(memories.id, memoryPeople.memoryId))
      .where(and(eq(memoryPeople.personId, parsed.data.personId), eq(memories.id, parsed.data.memoryId), SHOWN, isNotNull(memories.fullPath)))
      .limit(1);
    if (!theirs.length || !(await choosePortraitPhoto(db, parsed.data.personId, parsed.data.memoryId))) return { ok: false };
  } else {
    await portraitBackToSite(db, parsed.data.personId);
  }
  revalidatePath(`/people/${parsed.data.personId}`);
  refresh();
  return { ok: true };
}

export async function createPlace(name: string): Promise<{ id: string; name: string } | null> {
  const viewer = await requireArchive();
  const clean = name.trim().slice(0, 120);
  if (!clean) return null;
  const db = await getDb();
  const same = await db
    .select({ id: places.id, name: places.name })
    .from(places)
    .where(sql`lower(${places.name}) = lower(${clean})`)
    .limit(1);
  if (same[0]) return same[0];
  const id = newId();
  await db.insert(places).values({ id, name: clean, createdBy: viewer.id });
  namesLater(viewer.id);
  refresh();
  return { id, name: clean };
}

export async function updatePlace(input: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = z
    .object({
      id: z.string().max(20),
      name: text(120).min(1),
      names: namesInput,
      about: optionalText(4000),
      lat: z.number().min(-90).max(90).nullable().optional(),
      lng: z.number().min(-180).max(180).nullable().optional(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const before = await db.select({ name: places.name, lat: places.lat, lng: places.lng }).from(places).where(eq(places.id, parsed.data.id)).limit(1);
  if (!before[0]) return { ok: false };
  await db
    .update(places)
    .set({
      name: parsed.data.name,
      about: parsed.data.about,
      // The editor doesn't show the point on the map: keep it unless it is sent.
      lat: parsed.data.lat !== undefined ? parsed.data.lat : before[0].lat,
      lng: parsed.data.lng !== undefined ? parsed.data.lng : before[0].lng,
      ...namesAfterEdit(before[0].name, parsed.data.name, parsed.data.names),
    })
    .where(eq(places.id, parsed.data.id));
  namesLater(viewer.id);
  translateLater(placeRefs(parsed.data.id), viewer.id);
  refresh();
  return { ok: true };
}

export async function deletePlace(id: string): Promise<void> {
  await requireAdmin();
  const db = await getDb();
  await db.delete(places).where(eq(places.id, id));
  refresh();
  redirect("/places");
}

// ---------------------------------------------------------------------------------------------
// Members and settings (admins)

export async function inviteMember(
  name: string,
  role: "admin" | "member",
  email?: string | null,
  relation?: string | null,
  /** Their language: the invitation email is in it, and the site opens in it (else the place's main language). */
  language?: string | null,
  /** Their card on the People page, chosen in the form (lib/my-card.ts: cardForInvitee). */
  card?: string | null,
): Promise<{ id: string; token: string; emailed: boolean } | { error: "email" | "taken" } | null> {
  const viewer = await requireAdmin();
  const clean = name.trim().slice(0, 80);
  if (!clean) return null;
  let address: string | null = null;
  if (email?.trim()) {
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) return { error: "email" };
    address = parsed.data;
  }
  // Only the owner makes admins.
  const safeRole = role === "admin" && viewer.role === "owner" ? "admin" : "member";
  const db = await getDb();
  if (address && (await db.select({ id: members.id }).from(members).where(eq(members.email, address)).limit(1))[0]) {
    return { error: "taken" };
  }
  const id = newId();
  const settingsRow = await getSettings(db);
  const theirs: Lang = isLang(language) ? language : isLang(settingsRow?.defaultLang) ? settingsRow.defaultLang : DEFAULT_LANG;
  await db.insert(members).values({ id, name: clean, role: safeRole, email: address, lang: theirs, invitedBy: viewer.name });
  // Their card on the People page: the one chosen, or one already called by their name, or a new one when
  // the inviter said who they are (lib/my-card.ts).
  const words = relation?.trim().slice(0, 120) || null;
  const chosen = typeof card === "string" && /^[a-z0-9]{1,20}$/.test(card) ? card : null;
  const personId = await cardForInvitee(db, id, clean, words, viewer.id, chosen);
  if (personId && words) {
    namesLater(viewer.id);
    translateLater(personRefs(personId), viewer.id);
  }
  const token = await makeInvite(db, id);
  let emailed = false;
  if (address) {
    emailed = await sendInvitation(address, theirs, nameFor(settingsRow, theirs), clean, `${await appUrl()}/join/${token}`, viewer.name, await invitePhotoUrl(settingsRow)).catch(() => false);
  }
  refresh();
  return { id, token, emailed };
}

/** Who may get a new link or be blocked: nobody touches the owner but the owner; only the owner touches admins. */
async function manageable(db: Db, viewer: Viewer, memberId: string): Promise<boolean> {
  // The public demo's door members stay as they are (lib/demo.ts), for every visitor after.
  if (isPublicDemo() && isDoorMember(memberId)) return false;
  const rows = await db.select({ role: members.role }).from(members).where(eq(members.id, memberId)).limit(1);
  const target = rows[0];
  if (!target) return false;
  if (target.role === "owner") return viewer.role === "owner" && memberId === viewer.id;
  if (target.role === "admin") return viewer.role === "owner";
  return true;
}

export async function newInviteLink(memberId: string): Promise<{ token: string } | null> {
  const viewer = await requireAdmin();
  const db = await getDb();
  if (!(await manageable(db, viewer, memberId))) return null;
  const token = await makeInvite(db, memberId);
  await db.update(members).set({ invitedBy: viewer.name }).where(eq(members.id, memberId));
  refresh();
  return { token };
}

export async function setBlocked(memberId: string, blocked: boolean): Promise<void> {
  const viewer = await requireAdmin();
  const db = await getDb();
  if (memberId === viewer.id || !(await manageable(db, viewer, memberId))) return;
  await db.update(members).set({ revokedAt: blocked ? new Date() : null }).where(eq(members.id, memberId));
  if (blocked) await db.delete(sessions).where(eq(sessions.memberId, memberId));
  refresh();
}

/**
 * An admin fixes how someone's name is written (an invitation made with a nickname or a typo): the
 * name everyone sees, written again in each language (lib/translate-run.ts namesLater). Their card on
 * People follows when it carried the same name; a card the family named otherwise stays as it is.
 * Whom an admin may change: as for blocking (manageable), and their own name.
 */
export async function renameMember(memberId: unknown, name: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireAdmin();
  const id = z.string().min(1).max(64).safeParse(memberId);
  const typed = z.string().safeParse(name);
  if (!id.success || !typed.success) return { ok: false };
  const clean = cleanName(typed.data);
  if (!clean) return { ok: false };
  const db = await getDb();
  if (id.data !== viewer.id && !(await manageable(db, viewer, id.data))) return { ok: false };
  if (isPublicDemo() && isDoorMember(id.data)) return { ok: false };
  const done = await renameMemberRow(db, id.data, clean);
  if (done === "missing") return { ok: false };
  if (done === "renamed") {
    namesLater(viewer.id);
    refresh();
  }
  return { ok: true };
}

/**
 * Removes someone altogether (admins), only when they added nothing (lib/members.ts): a test
 * account, a wrong invitation. Their devices, links and own photo go with them, and so does their
 * card on People when no memory names it (made by the invitation); a card in memories stays.
 * Anyone who added something can only be blocked.
 */
export async function removeMember(memberId: string): Promise<{ ok: boolean; error?: "added" }> {
  const viewer = await requireAdmin();
  const db = await getDb();
  if (memberId === viewer.id || !(await manageable(db, viewer, memberId))) return { ok: false };
  const { membersWithNothing } = await import("@/lib/members");
  if (!(await membersWithNothing(db, [memberId])).has(memberId)) return { ok: false, error: "added" };
  const row = (await db.select({ photo: members.photo, personId: members.personId }).from(members).where(eq(members.id, memberId)).limit(1))[0];
  if (!row) return { ok: false };
  await db.delete(members).where(eq(members.id, memberId));
  if (row.personId) {
    const named = await db.select({ id: memoryPeople.memoryId }).from(memoryPeople).where(eq(memoryPeople.personId, row.personId)).limit(1);
    const claimed = await db.select({ id: members.id }).from(members).where(eq(members.personId, row.personId)).limit(1);
    if (named.length === 0 && claimed.length === 0) await db.delete(people).where(eq(people.id, row.personId));
  }
  await deleteMedia([row.photo]);
  refresh();
  return { ok: true };
}

export async function updateSettings(input: unknown): Promise<{ ok: boolean }> {
  await requireAdmin();
  const parsed = z
    .object({
      name: text(80).min(1),
      names: z.object({ he: text(80), de: text(80), en: text(80) }).partial().default({}),
      fullName: optionalText(160),
      born: optionalText(20),
      died: optionalText(20),
      about: optionalText(4000),
      defaultLang: z.enum(["he", "de", "en"]),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  await db.update(settings).set({ ...parsed.data, updatedAt: new Date() }).where(eq(settings.id, 1));
  // One place for their name: the card on the People page follows (lib/subject-name.ts).
  await nameSubjectCard(db, parsed.data.name, parsed.data.names);
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// The AI (each call is made by a button)

async function placeContext(db: Db) {
  const s = await getSettings(db);
  const [ppl, plc] = await Promise.all([
    db.select({ name: people.name }).from(people),
    db.select({ name: places.name }).from(places),
  ]);
  return {
    name: s?.name ?? "",
    born: s?.born ?? null,
    died: s?.died ?? null,
    people: ppl.map((row) => row.name),
    places: plc.map((row) => row.name),
  };
}

export async function aiSuggestPhotos(
  photos: { index: number; jpegBase64: string; words: string; date: string | null }[],
  lang: Lang,
): Promise<{ ok: true; suggestions: PhotoSuggestion[] } | { ok: false; error: string }> {
  const viewer = await requireMember();
  if (!aiEnabled()) return { ok: false, error: "off" };
  const parsed = z
    .array(
      z.object({
        index: z.number().int().min(0).max(100),
        jpegBase64: z.string().max(400_000).regex(/^[A-Za-z0-9+/=]+$/),
        words: z.string().max(4000),
        date: z.string().max(20).nullable(),
      }),
    )
    .min(1)
    .max(12)
    .safeParse(photos);
  if (!parsed.success || !isLang(lang)) return { ok: false, error: "invalid" };
  const db = await getDb();
  try {
    const suggestions = await suggestForPhotos(db, parsed.data, await placeContext(db), lang, viewer.id);
    return { ok: true, suggestions };
  } catch (error) {
    return { ok: false, error: error instanceof AiError ? error.message : "failed" };
  }
}

export async function askQuestion(
  question: string,
  lang: Lang,
): Promise<{ ok: true; answer: string; memoryIds: string[] } | { ok: false; error: string }> {
  const viewer = await requireArchive();
  if (!aiEnabled()) return { ok: false, error: "off" };
  const clean = question.trim().slice(0, 1000);
  if (!clean || !isLang(lang)) return { ok: false, error: "invalid" };
  const db = await getDb();
  const cards = await loadCards(db, undefined);
  if (cards.length === 0) return { ok: false, error: "none" };
  try {
    const result = await askMemories(db, clean, buildCorpus(cards), await placeContext(db), lang, viewer.id);
    const known = new Set(cards.map((card) => card.id));
    return { ok: true, answer: result.answer, memoryIds: result.memoryIds.filter((id) => known.has(id)) };
  } catch (error) {
    return { ok: false, error: error instanceof AiError ? error.message : "failed" };
  }
}

/** The AI looks at one saved photo: its note and keywords are kept; suggested words are returned. */
export async function aiDescribeMemory(id: string, lang: Lang): Promise<{ ok: true; words: string } | { ok: false; error: string }> {
  const viewer = await requireMember();
  if (!aiEnabled()) return { ok: false, error: "off" };
  if (!isLang(lang)) return { ok: false, error: "invalid" };
  const db = await getDb();
  // Only whoever added the photo, or an admin: it costs money and rewrites the memory (as the button on app/m/[id]).
  if (!(await editableMemory(db, viewer, id))) return { ok: false, error: "invalid" };
  const card = await getMemory(db, id);
  if (!card?.thumbPath) return { ok: false, error: "invalid" };
  const file = await readMedia(card.thumbPath);
  if (!file || file === "unsatisfiable") return { ok: false, error: "invalid" };
  const bytes = Buffer.isBuffer(file.body) ? file.body : Buffer.from(await new Response(file.body).arrayBuffer());
  try {
    const [suggestion] = await suggestForPhotos(
      db,
      [{ index: 0, jpegBase64: bytes.toString("base64"), words: card.text, date: dateValue(card) || null }],
      await placeContext(db),
      lang,
      viewer.id,
    );
    if (!suggestion) return { ok: false, error: "failed" };
    const tags = Array.from(new Set([...card.tags, ...suggestion.keywords])).slice(0, 12);
    await db.update(memories).set({ aiNote: suggestion.description.slice(0, 1000), tags }).where(eq(memories.id, id));
    refresh();
    return { ok: true, words: suggestion.words };
  } catch (error) {
    return { ok: false, error: error instanceof AiError ? error.message : "failed" };
  }
}


// ---------------------------------------------------------------------------------------------
// The wall: words without a photo

/** A note on the wall: for everyone, or personal (only in the personal area: lib/calm.ts). */
export async function addNote(body: string, personal: unknown = false): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  const value = typeof body === "string" ? body.trim().slice(0, 4000) : "";
  if (!value) return { ok: false };
  const db = await getDb();
  const id = newId();
  await db.insert(notes).values({ id, memberId: viewer.id, text: value, personal: personal === true });
  translateLater([{ kind: "note", id }], viewer.id);
  alertLater();
  refresh();
  return { ok: true };
}

/**
 * Puts a note right (a name written wrong, a typo): its writer, or an admin. It is marked as edited;
 * who did it is kept on the note, not shown. Its translations are made again from the new words.
 */
export async function editNote(id: string, body: string): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  const value = typeof body === "string" ? body.trim().slice(0, 4000) : "";
  if (!value) return { ok: false };
  const db = await getDb();
  const rows = await db.select({ memberId: notes.memberId, text: notes.text }).from(notes).where(eq(notes.id, id)).limit(1);
  if (!rows[0] || (rows[0].memberId !== viewer.id && !isAdmin(viewer))) return { ok: false };
  if (rows[0].text === value) return { ok: true };
  await db.update(notes).set({ text: value, editedAt: new Date(), editedBy: viewer.id }).where(eq(notes.id, id));
  translateLater([{ kind: "note", id }], viewer.id);
  refresh();
  return { ok: true };
}

export async function deleteNote(id: string): Promise<void> {
  const viewer = await requireArchive();
  const db = await getDb();
  const rows = await db.select({ memberId: notes.memberId }).from(notes).where(eq(notes.id, id)).limit(1);
  if (!rows[0] || (rows[0].memberId !== viewer.id && !isAdmin(viewer))) return;
  await db.delete(notes).where(eq(notes.id, id));
  refresh();
}

// ---------------------------------------------------------------------------------------------
// Hearts and replies under a note (components/NoteReplies.tsx): whoever sees the note (lib/note-replies.ts)

const idInput = z.string().min(1).max(64);

/** The note, if this viewer may see it (a personal one: its writer and whoever sees more than the selection). */
async function seenNote(db: Db, viewer: Viewer, noteId: unknown): Promise<string | null> {
  const parsed = idInput.safeParse(noteId);
  if (!parsed.success) return null;
  const row = (await db.select({ id: notes.id, personal: notes.personal, memberId: notes.memberId }).from(notes).where(eq(notes.id, parsed.data)).limit(1))[0];
  if (!row) return null;
  return seesNote(await reachOf(db, await getSettings(db), viewer), row) ? row.id : null;
}

/** A reply (or an answer to one), if this viewer may see its note. */
async function seenReply(
  db: Db,
  viewer: Viewer,
  replyId: unknown,
): Promise<{ id: string; noteId: string; parentId: string | null; memberId: string | null; text: string } | null> {
  const parsed = idInput.safeParse(replyId);
  if (!parsed.success) return null;
  const row = (
    await db
      .select({ id: noteComments.id, noteId: noteComments.noteId, parentId: noteComments.parentId, memberId: noteComments.memberId, text: noteComments.text })
      .from(noteComments)
      .where(eq(noteComments.id, parsed.data))
      .limit(1)
  )[0];
  if (!row || !(await seenNote(db, viewer, row.noteId))) return null;
  return row;
}

export async function toggleNoteHeart(noteId: unknown): Promise<{ hearted: boolean }> {
  const viewer = await requireMember();
  const db = await getDb();
  const id = await seenNote(db, viewer, noteId);
  if (!id) return { hearted: false };
  const where = and(eq(noteHearts.noteId, id), eq(noteHearts.memberId, viewer.id));
  const existing = await db.select({ id: noteHearts.noteId }).from(noteHearts).where(where).limit(1);
  if (existing[0]) {
    await db.delete(noteHearts).where(where);
    refresh();
    return { hearted: false };
  }
  await db.insert(noteHearts).values({ noteId: id, memberId: viewer.id }).onConflictDoNothing();
  refresh();
  return { hearted: true };
}

/**
 * A reply under a note, or (`toId`: the reply or answer tapped) an answer under a reply, one step in:
 * an answer to an answer goes under the same reply. Seen wherever the note is seen, translated like
 * every word written here. The note's writer, and whoever is answered, get an email (lib/reply-send.ts).
 */
export async function addNoteComment(noteId: unknown, body: unknown, toId: unknown = null): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  const value = typeof body === "string" ? body.trim().slice(0, 4000) : "";
  if (!value) return { ok: false };
  const db = await getDb();
  const note = await seenNote(db, viewer, noteId);
  if (!note) return { ok: false };
  let parentId: string | null = null;
  let answered: string | null = null;
  if (toId !== null && toId !== undefined) {
    const to = await seenReply(db, viewer, toId);
    if (!to || to.noteId !== note) return { ok: false };
    parentId = to.parentId ?? to.id;
    answered = to.memberId;
  }
  const id = newId();
  await db.insert(noteComments).values({ id, noteId: note, parentId, memberId: viewer.id, toMemberId: answered, text: value });
  translateLater([{ kind: "note.comment", id }], viewer.id);
  replyMailLater("note", id);
  refresh();
  return { ok: true };
}

/**
 * The email about a new comment (on a memory) or reply (under a note) goes after the answer, so no one
 * waits; to whom it belongs, at most one an hour (lib/reply-send.ts). Not in the public demo, nor where
 * no email can go.
 */
function replyMailLater(kind: "memory" | "note", id: string): void {
  if (isPublicDemo() || (process.env.VERCEL && !mailConfig())) return;
  after(async () => {
    try {
      await sendReplyEmails(await getDb(), { kind, id, site: await siteUrl(), send: sendHtml });
    } catch {
      // An email that could not go is not sent again: the reply is on the note.
    }
  });
}

/** Its writer changes a reply: it then says "edited", and its translations are made again. */
export async function editNoteComment(replyId: unknown, body: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  const value = typeof body === "string" ? body.trim().slice(0, 4000) : "";
  if (!value) return { ok: false };
  const db = await getDb();
  const reply = await seenReply(db, viewer, replyId);
  if (!reply || reply.memberId !== viewer.id) return { ok: false };
  if (reply.text === value) return { ok: true };
  await db.update(noteComments).set({ text: value, editedAt: new Date() }).where(eq(noteComments.id, reply.id));
  translateLater([{ kind: "note.comment", id: reply.id }], viewer.id);
  refresh();
  return { ok: true };
}

/** Its writer or an admin takes a reply away. */
export async function deleteNoteComment(replyId: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  const db = await getDb();
  const reply = await seenReply(db, viewer, replyId);
  if (!reply || (reply.memberId !== viewer.id && !isAdmin(viewer))) return { ok: false };
  await db.delete(noteComments).where(eq(noteComments.id, reply.id));
  refresh();
  return { ok: true };
}

export async function toggleNoteCommentHeart(replyId: unknown): Promise<{ hearted: boolean }> {
  const viewer = await requireMember();
  const db = await getDb();
  const reply = await seenReply(db, viewer, replyId);
  if (!reply) return { hearted: false };
  const where = and(eq(noteCommentHearts.commentId, reply.id), eq(noteCommentHearts.memberId, viewer.id));
  const existing = await db.select({ id: noteCommentHearts.commentId }).from(noteCommentHearts).where(where).limit(1);
  if (existing[0]) {
    await db.delete(noteCommentHearts).where(where);
    refresh();
    return { hearted: false };
  }
  await db.insert(noteCommentHearts).values({ commentId: reply.id, memberId: viewer.id }).onConflictDoNothing();
  refresh();
  return { hearted: true };
}

// ---------------------------------------------------------------------------------------------
// Asking to come in, without a link. The device keeps a token; once approved, it comes in.

const MAX_PENDING = 100;

export type RequestState = { status: "sent" | "error" | "tooMany" } | undefined;

export async function requestAccess(_: RequestState, formData: FormData): Promise<RequestState> {
  const parsed = z
    .object({ name: text(80).min(1), relation: optionalText(200), message: optionalText(1000) })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error" };
  // The field people never see (components/RequestForm.tsx): a bot filled it. Nothing is kept.
  const trap = formData.get("website");
  if (typeof trap === "string" && trap.trim()) return { status: "sent" };
  const db = await getDb();
  const jar = await cookies();
  // This device asked already and is still waiting: the same answer, its cookie (and request) kept (lib/request-guard.ts).
  if (await pendingRequest(db, jar.get(REQUEST_COOKIE)?.value)) return { status: "sent" };
  if (!allowRequest(senderOf(await headers()))) return { status: "tooMany" };
  const open = await db.select({ id: accessRequests.id }).from(accessRequests).where(eq(accessRequests.status, "pending")).limit(MAX_PENDING);
  if (open.length >= MAX_PENDING) return { status: "tooMany" };
  const token = newToken();
  await db.insert(accessRequests).values({
    id: newId(),
    name: parsed.data.name,
    relation: parsed.data.relation,
    message: parsed.data.message,
    tokenHash: hashToken(token),
  });
  jar.set(REQUEST_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 365 * 24 * 60 * 60,
  });
  alertLater();
  return { status: "sent" };
}

/** How many suggestions one member may have waiting at a time. */
const MAX_SUGGESTED = 10;

export type SuggestState = { status: "sent" | "error" | "email" | "taken" | "tooMany" } | undefined;

/**
 * A member suggests someone to invite (app/suggest): their name, email, the invitation's language,
 * and who they are. It waits on Manage → Requests for an admin, who approves it (an invitation goes
 * by email, decideRequest) or not. The same address waiting already is not added twice.
 */
export async function suggestPerson(input: unknown): Promise<SuggestState> {
  const viewer = await requireMember();
  const parsed = z
    .object({ name: text(80).min(1), email: z.string().max(200), lang: z.string().max(5), relation: optionalText(200), message: optionalText(1000) })
    .safeParse(input);
  if (!parsed.success) return { status: "error" };
  const mail = emailSchema.safeParse(parsed.data.email);
  if (!mail.success) return { status: "email" };
  const db = await getDb();
  if ((await db.select({ id: members.id }).from(members).where(eq(members.email, mail.data)).limit(1))[0]) return { status: "taken" };
  const waiting = await db.select({ id: accessRequests.id, email: accessRequests.email, by: accessRequests.suggestedBy }).from(accessRequests).where(eq(accessRequests.status, "pending")).limit(MAX_PENDING);
  if (waiting.some((one) => one.email === mail.data)) return { status: "sent" };
  if (waiting.length >= MAX_PENDING || waiting.filter((one) => one.by === viewer.id).length >= MAX_SUGGESTED) return { status: "tooMany" };
  await db.insert(accessRequests).values({
    id: newId(),
    name: parsed.data.name,
    email: mail.data,
    relation: parsed.data.relation,
    message: parsed.data.message,
    // Nobody comes in with this one: a suggestion has no device waiting (approval sends an invitation).
    tokenHash: hashToken(newToken()),
    suggestedBy: viewer.id,
    lang: isLang(parsed.data.lang) ? parsed.data.lang : null,
  });
  alertLater();
  return { status: "sent" };
}

/** The device whose request was approved comes in. */
export async function enterApproved(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(REQUEST_COOKIE)?.value;
  if (!token) redirect("/signin");
  const db = await getDb();
  const rows = await db
    .select({ memberId: accessRequests.memberId, status: accessRequests.status, revokedAt: members.revokedAt })
    .from(accessRequests)
    .leftJoin(members, eq(members.id, accessRequests.memberId))
    .where(eq(accessRequests.tokenHash, hashToken(token)))
    .limit(1);
  const row = rows[0];
  if (!row || row.status !== "approved" || !row.memberId || row.revokedAt) redirect("/signin");
  await startSession(db, row.memberId, (await headers()).get("user-agent"));
  jar.delete(REQUEST_COOKIE);
  redirect("/");
}

export async function decideRequest(id: string, approve: boolean): Promise<void> {
  const viewer = await requireAdmin();
  const db = await getDb();
  const rows = await db.select().from(accessRequests).where(eq(accessRequests.id, id)).limit(1);
  const request = rows[0];
  if (!request || request.status !== "pending") return;
  let memberId: string | null = null;
  if (approve) {
    const taken = request.email
      ? (await db.select({ id: members.id }).from(members).where(eq(members.email, request.email)).limit(1))[0]
      : undefined;
    if (request.suggestedBy && taken) {
      // Suggested, but already here by now: nothing to send.
      memberId = taken.id;
    } else if (request.suggestedBy) {
      // A member's suggestion: invited as an admin invites (inviteMember), in the language asked for, from whoever suggested them.
      memberId = newId();
      const settingsRow = await getSettings(db);
      const theirs: Lang = isLang(request.lang) ? request.lang : isLang(settingsRow?.defaultLang) ? settingsRow.defaultLang : DEFAULT_LANG;
      const by = (await db.select({ name: members.name }).from(members).where(eq(members.id, request.suggestedBy)).limit(1))[0]?.name ?? viewer.name;
      await db.insert(members).values({ id: memberId, name: request.name, role: "member", email: request.email, lang: theirs, invitedBy: by });
      const words = request.relation?.trim().slice(0, 120) || null;
      const personId = await cardForInvitee(db, memberId, request.name, words, viewer.id);
      if (personId && words) {
        namesLater(viewer.id);
        translateLater(personRefs(personId), viewer.id);
      }
      // The public demo sends no email (lib/demo.ts): the new member is there, the invitation isn't sent.
      if (request.email && !isPublicDemo()) {
        const token = await makeInvite(db, memberId);
        await sendInvitation(request.email, theirs, nameFor(settingsRow, theirs), request.name, `${await appUrl()}/join/${token}`, by, await invitePhotoUrl(settingsRow)).catch(() => false);
      }
    } else {
      memberId = newId();
      await db.insert(members).values({ id: memberId, name: request.name, role: "member", email: taken ? null : request.email });
    }
  }
  await db
    .update(accessRequests)
    .set({ status: approve ? "approved" : "declined", memberId, decidedBy: viewer.id, decidedAt: new Date() })
    .where(eq(accessRequests.id, id));
  refresh();
}

/**
 * A request to come in from someone already here (a new device, no link at hand): the device that
 * asked comes into their own account (enterApproved), and no second person is made. Only into a
 * family member's account (admins and the owner use their personal link), and never for a member's
 * suggestion (it has no device waiting). An address that came with the request (Google) becomes
 * theirs only if they have none and nobody else has it.
 */
export async function connectRequest(input: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireAdmin();
  const parsed = z.object({ id: z.string().max(40), memberId: z.string().max(40) }).safeParse(input);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const request = (await db.select().from(accessRequests).where(eq(accessRequests.id, parsed.data.id)).limit(1))[0];
  if (!request || request.status !== "pending" || request.suggestedBy) return { ok: false };
  const member = (
    await db
      .select({ id: members.id, email: members.email })
      .from(members)
      .where(and(eq(members.id, parsed.data.memberId), eq(members.role, "member"), isNull(members.revokedAt)))
      .limit(1)
  )[0];
  if (!member) return { ok: false };
  if (request.email && !member.email) {
    const owner = (await db.select({ id: members.id }).from(members).where(eq(members.email, request.email)).limit(1))[0];
    if (!owner) await db.update(members).set({ email: request.email }).where(eq(members.id, member.id));
  }
  await db
    .update(accessRequests)
    .set({ status: "approved", memberId: member.id, decidedBy: viewer.id, decidedAt: new Date() })
    .where(and(eq(accessRequests.id, request.id), eq(accessRequests.status, "pending")));
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// My settings

export async function updateMyName(name: string): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  if (isPublicDemo() && isDoorMember(viewer.id)) return { ok: false }; // The door's members keep their names (lib/demo.ts).
  const clean = name.trim().slice(0, 80);
  if (!clean) return { ok: false };
  const db = await getDb();
  // Written again in each language (lib/translate-run.ts namesLater), as is my own card on the People page.
  await db.update(members).set({ name: clean, names: {} }).where(and(eq(members.id, viewer.id), sql`${members.name} <> ${clean}`));
  const me = (await db.select({ personId: members.personId }).from(members).where(eq(members.id, viewer.id)).limit(1))[0];
  if (me?.personId) await db.update(people).set({ name: clean, names: {} }).where(and(eq(people.id, me.personId), sql`${people.name} <> ${clean}`));
  namesLater(viewer.id);
  refresh();
  return { ok: true };
}

/**
 * How I knew the person remembered, on my own card on the People page (lib/my-card.ts). Claiming
 * a card others already made for me ("this is me") links it; otherwise my card is made now.
 */
export async function saveMyRelation(input: unknown): Promise<{ ok: true; personId: string } | { ok: false }> {
  const viewer = await requireMember();
  const parsed = z.object({ relation: text(120), claim: z.string().regex(/^[a-z0-9]{8,20}$/).optional() }).safeParse(input);
  if (!parsed.success) return { ok: false };
  const relation = parsed.data.relation || null;
  const db = await getDb();
  const me = (await db.select({ personId: members.personId }).from(members).where(eq(members.id, viewer.id)).limit(1))[0];
  let personId = me?.personId ?? null;
  try {
    if (!personId && parsed.data.claim) {
      if (!(await isUnclaimed(db, parsed.data.claim))) return { ok: false };
      personId = parsed.data.claim;
      await db.update(members).set({ personId }).where(eq(members.id, viewer.id));
      // A card made by others keeps its words until I write my own.
      if (relation) await db.update(people).set({ relation }).where(eq(people.id, personId));
    } else if (personId) {
      await db.update(people).set({ relation }).where(eq(people.id, personId));
    } else {
      personId = newId();
      await db.insert(people).values({ id: personId, name: viewer.name, relation, createdBy: viewer.id });
      await db.update(members).set({ personId }).where(eq(members.id, viewer.id));
      namesLater(viewer.id);
    }
  } catch {
    // Someone else claimed the same card a moment ago (members.person_id is unique).
    return { ok: false };
  }
  await db.update(members).set({ relationAskedAt: new Date() }).where(eq(members.id, viewer.id));
  translateLater(personRefs(personId), viewer.id);
  // No refresh of the page I am on: the home page's card stays to say it is done. The People
  // pages read fresh on the next visit anyway.
  return { ok: true, personId };
}

/** "Later" on the home page's card: asked once; My settings keeps the question. */
export async function skipMyRelation(): Promise<void> {
  const viewer = await requireMember();
  const db = await getDb();
  await db.update(members).set({ relationAskedAt: new Date() }).where(eq(members.id, viewer.id));
}

const MAX_FACE_BYTES = 400_000;

/**
 * My photo, chosen here (not only Google's): the browser crops it to a small square JPEG
 * (components/MyPhoto.tsx). It is kept with the other photos, under a new address each time,
 * and the old one is deleted.
 */
export async function setMyPhoto(form: FormData): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  if (isPublicDemo()) return { ok: false }; // The public demo takes no uploads (lib/demo.ts).
  const file = form.get("photo");
  if (!(file instanceof File) || file.type !== "image/jpeg" || file.size === 0 || file.size > MAX_FACE_BYTES) return { ok: false };
  const body = await file.arrayBuffer();
  const head = new Uint8Array(body, 0, 3);
  if (head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff) return { ok: false };
  const path = `m/${newId()}/face.jpg`;
  await saveMedia(path, body, "image/jpeg");
  const db = await getDb();
  const before = await db.select({ photo: members.photo }).from(members).where(eq(members.id, viewer.id)).limit(1);
  await db.update(members).set({ photo: path }).where(eq(members.id, viewer.id));
  await deleteMedia([before[0]?.photo ?? null]);
  refresh();
  return { ok: true };
}

/** Back to Google's photo (if there is one), or to the first letter of my name. */
export async function removeMyPhoto(): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  const db = await getDb();
  const before = await db.select({ photo: members.photo }).from(members).where(eq(members.id, viewer.id)).limit(1);
  await db.update(members).set({ photo: null }).where(eq(members.id, viewer.id));
  await deleteMedia([before[0]?.photo ?? null]);
  refresh();
  return { ok: true };
}


// ---------------------------------------------------------------------------------------------
// Translation: made once per text and language, kept for everyone.

const refSchema = z.object({
  kind: z.enum(TEXT_KINDS),
  // A chat message in a waiting moment: "<moment id>-<its place>".
  id: z.string().regex(/^[a-z0-9]{8,20}(-\d{1,4})?$/),
});

export async function translateRefs(
  refs: TextRef[],
  lang: Lang,
): Promise<{ ok: true; texts: Record<string, string> } | { ok: false; error: string }> {
  const viewer = await requireMember();
  if (!aiEnabled() && !fakeAi()) return { ok: false, error: "off" };
  const parsed = z.array(refSchema).max(300).safeParse(refs);
  if (!parsed.success || !isLang(lang)) return { ok: false, error: "invalid" };
  const db = await getDb();
  // Waiting words ("To review") are only their bringer's to read, so only theirs to translate.
  const readable = await readableRefs(db, parsed.data, viewer.id, await reachOf(db, await getSettings(db), viewer));
  try {
    const done = await translateMissing(db, readable, lang, (items, target, personName) => translateBatch(db, items, target, personName, viewer.id));
    // Always in all three languages: the other two are made after the answer has gone out.
    translateLater(readable, viewer.id, LANGS.filter((other) => other !== lang));
    return { ok: true, texts: Object.fromEntries(done) };
  } catch (error) {
    return { ok: false, error: error instanceof AiError ? error.message : "failed" };
  }
}

// ---------------------------------------------------------------------------------------------
// Sign-in by email: a link for 30 minutes, single use. Same answer whether or not the address
// is known, so nobody can find out who is a member.

export type LinkState = { status: "sent" | "invalid" | "off" } | undefined;

export async function sendLoginLink(_: LinkState, formData: FormData): Promise<LinkState> {
  if (!emailSignInAvailable()) return { status: "off" };
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { status: "invalid" };
  const email = parsed.data;
  const base = await appUrl();
  // Whether the address is a member's is looked at only after the answer has gone out: the same
  // answer, as fast, either way. At most a few links an hour per member (lib/login-link.ts).
  after(async () => {
    try {
      const db = await getDb();
      const link = await issueLoginLink(db, email);
      if (!link) return;
      const settingsRow = await getSettings(db);
      const lang = isLang(link.lang) ? link.lang : isLang(settingsRow?.defaultLang) ? settingsRow.defaultLang : DEFAULT_LANG;
      await sendSignInLink(email, lang, nameFor(settingsRow, lang), `${base}/login/${link.token}`, invitePhotoAt(base, settingsRow));
    } catch {
      // Nothing to tell: the answer went out already, and it is the same either way.
    }
  });
  return { status: "sent" };
}

/**
 * From an invitation: a link to the address the invited person gives (any address, Google or
 * not). Using the link confirms the address, makes it theirs, and brings this device in. At most
 * five links an hour per invitation.
 */
export type InviteEmailState = { status: "sent" | "invalid" | "taken" | "off" | "tooMany" | "expired" } | undefined;

export async function sendInviteEmailLink(_: InviteEmailState, formData: FormData): Promise<InviteEmailState> {
  if (!emailSignInAvailable()) return { status: "off" };
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { status: "invalid" };
  const db = await getDb();
  const invited = await memberForInvite(db, String(formData.get("token") ?? ""));
  if (!invited) return { status: "expired" };
  const owner = (await db.select({ id: members.id }).from(members).where(eq(members.email, parsed.data)).limit(1))[0];
  if (owner && owner.id !== invited.id) return { status: "taken" };
  const recent = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(loginTokens)
    .where(and(eq(loginTokens.memberId, invited.id), gt(loginTokens.createdAt, new Date(Date.now() - 60 * 60 * 1000))));
  if ((recent[0]?.n ?? 0) >= 5) return { status: "tooMany" };
  const token = newToken();
  await db.insert(loginTokens).values({ id: hashToken(token), memberId: invited.id, email: parsed.data, expiresAt: new Date(Date.now() + 60 * 60 * 1000) });
  const settingsRow = await getSettings(db);
  const lang = isLang(invited.lang) ? invited.lang : isLang(settingsRow?.defaultLang) ? settingsRow.defaultLang : DEFAULT_LANG;
  const sent = await sendSignInLink(parsed.data, lang, nameFor(settingsRow, lang), `${await appUrl()}/login/${token}`, await invitePhotoUrl(settingsRow)).catch(() => false);
  return sent === false ? { status: "off" } : { status: "sent" };
}

export async function enterWithEmailLink(formData: FormData): Promise<void> {
  const token = String(formData.get("token") ?? "");
  const db = await getDb();
  const row = (
    await db
      .select({ memberId: loginTokens.memberId, email: loginTokens.email })
      .from(loginTokens)
      .innerJoin(members, eq(members.id, loginTokens.memberId))
      .where(and(eq(loginTokens.id, hashToken(token)), isNull(loginTokens.usedAt), gt(loginTokens.expiresAt, new Date()), isNull(members.revokedAt)))
      .limit(1)
  )[0];
  if (!row) redirect(`/login/${encodeURIComponent(token)}`);
  await db.update(loginTokens).set({ usedAt: new Date() }).where(eq(loginTokens.id, hashToken(token)));
  // A link from an invitation confirms its address: it becomes the member's own, unless someone
  // else took it in the meantime.
  if (row.email) {
    const owner = (await db.select({ id: members.id }).from(members).where(eq(members.email, row.email)).limit(1))[0];
    if (!owner || owner.id === row.memberId) await db.update(members).set({ email: row.email }).where(eq(members.id, row.memberId));
  }
  await startSession(db, row.memberId, (await headers()).get("user-agent"));
  redirect("/");
}

/** My own email address: lets me sign in with Google or an email link too. */
export async function updateMyEmail(email: string): Promise<{ ok: boolean; error?: "email" | "taken" }> {
  const viewer = await requireMember();
  if (isPublicDemo()) return { ok: false, error: "email" }; // No email in the public demo (lib/demo.ts).
  const db = await getDb();
  if (!email.trim()) {
    await db.update(members).set({ email: null }).where(eq(members.id, viewer.id));
    refresh();
    return { ok: true };
  }
  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) return { ok: false, error: "email" };
  const other = (await db.select({ id: members.id }).from(members).where(eq(members.email, parsed.data)).limit(1))[0];
  if (other && other.id !== viewer.id) return { ok: false, error: "taken" };
  await db.update(members).set({ email: parsed.data }).where(eq(members.id, viewer.id));
  refresh();
  return { ok: true };
}


// ---------------------------------------------------------------------------------------------
// A shared Google Photos album: read its list, then bring photos in a few at a time.

export async function previewGoogleAlbum(
  link: string,
): Promise<{ ok: true; title: string | null; items: { id: string; baseUrl: string; width: number; height: number; date: string | null; clock: string | null }[] } | { ok: false; error: "link" | "empty" | "failed" }> {
  await requireArchive();
  if (isPublicDemo()) return { ok: false, error: "failed" }; // The public demo takes no uploads (lib/demo.ts).
  if (!isGoogleAlbumUrl(link)) return { ok: false, error: "link" };
  try {
    const album = await fetchAlbum(link);
    if (album.items.length === 0) return { ok: false, error: "empty" };
    return {
      ok: true,
      title: album.title,
      items: album.items.slice(0, 500).map((item) => {
        const day = item.takenAt ? dayOf(item.takenAt) : null;
        return { id: item.id, baseUrl: item.baseUrl, width: item.width, height: item.height, date: day?.date ?? null, clock: day?.clock ?? null };
      }),
    };
  } catch {
    return { ok: false, error: "failed" };
  }
}

async function download(url: string): Promise<ArrayBuffer> {
  if (!isGoogleImageUrl(url.split("=")[0])) throw new Error("not-google");
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`download-${response.status}`);
  const type = response.headers.get("content-type") ?? "";
  if (!type.startsWith("image/")) throw new Error("not-an-image");
  const body = await response.arrayBuffer();
  if (body.byteLength > 25 * 1024 * 1024) throw new Error("too-large");
  return body;
}

const googleItem = dateInput.extend({
  baseUrl: z.string().max(2000),
  width: z.number().int().positive().max(40000),
  height: z.number().int().positive().max(40000),
  clock: z.string().max(30).optional().nullable(),
  text: text(4000).default(""),
  tags: z.array(text(40)).max(12).default([]),
  aiNote: optionalText(1000),
  phash: z.string().regex(/^[0-9a-f]{16}$/).optional().nullable(),
});

/**
 * Brings up to 4 album photos to the bringer's "To review" list (app/import-actions.ts), not onto
 * the timeline: Google sends them at 2048 and 640 px, they are stored like any photo, and the
 * chosen people and place go with them. The AI then looks them over there, also for photos the
 * family may want to see first, and only what the person publishes appears for everyone.
 */
export async function bringGoogleItems(input: unknown): Promise<{ ok: true; ids: string[] } | { ok: false }> {
  const viewer = await requireArchive();
  if (isPublicDemo()) return { ok: false }; // The public demo takes no uploads (lib/demo.ts).
  const parsed = z.object({ items: z.array(googleItem).min(1).max(4) }).and(shared).safeParse(input);
  if (!parsed.success) return { ok: false };
  const { items, personIds, placeId, placeName, spot } = parsed.data;
  if (items.some((item) => !isGoogleImageUrl(item.baseUrl))) return { ok: false };
  const db = await getDb();
  const { validPeople, validPlace } = await knownIds(db, personIds, placeId, { placeName, spot, viewerId: viewer.id });
  const ids: string[] = [];
  try {
    for (const item of items) {
      const id = newId();
      const scale = Math.min(1, 2048 / Math.max(item.width, item.height));
      const [full, thumb] = await Promise.all([download(sized(item.baseUrl, 2048)), download(sized(item.baseUrl, 640))]);
      await saveMedia(`m/${id}/full.jpg`, full);
      await saveMedia(`m/${id}/thumb.jpg`, thumb);
      // The photo in high quality too, for downloading (components/add/photo-files.ts BEST_SIZE); without it the photo is still whole.
      const best = Math.max(item.width, item.height) > 2048 ? await download(sized(item.baseUrl, 4032)).catch(() => null) : null;
      if (best) await saveMedia(`m/${id}/best.jpg`, best);
      const date = parseDate(item.date, item.approx);
      const takenAt = cameraTime(item.clock);
      await db.insert(inbox).values({
        id,
        ownerId: viewer.id,
        source: "google",
        fullPath: `m/${id}/full.jpg`,
        thumbPath: `m/${id}/thumb.jpg`,
        bestPath: best ? `m/${id}/best.jpg` : null,
        width: Math.round(item.width * scale),
        height: Math.round(item.height * scale),
        bytes: full.byteLength + thumb.byteLength + (best?.byteLength ?? 0),
        takenAt,
        date: date.precision === "none" ? null : (item.date ?? null),
        approx: date.approx,
        dateSource: date.precision === "none" ? null : takenAt ? "camera" : null,
        words: item.text,
        tags: item.tags,
        aiNote: item.aiNote ?? null,
        placeId: validPlace,
        spot: spot ?? null,
        spotDone: !!spot,
        personIds: validPeople,
        aiDone: false,
      });
      ids.push(id);
    }
  } catch {
    if (ids.length === 0) return { ok: false };
  }
  revalidatePath("/inbox");
  return { ok: true, ids };
}

/** AI suggestions for album photos: the server fetches the small versions from Google itself. */
export async function aiSuggestGoogle(
  photos: { index: number; baseUrl: string; words: string; date: string | null }[],
  lang: Lang,
): Promise<{ ok: true; suggestions: PhotoSuggestion[] } | { ok: false; error: string }> {
  const viewer = await requireArchive();
  if (isPublicDemo()) return { ok: false, error: "off" }; // The public demo takes no uploads (lib/demo.ts).
  if (!aiEnabled()) return { ok: false, error: "off" };
  if (!isLang(lang) || photos.length === 0 || photos.length > 8 || photos.some((photo) => !isGoogleImageUrl(photo.baseUrl))) {
    return { ok: false, error: "invalid" };
  }
  const db = await getDb();
  try {
    const inputs = await Promise.all(
      photos.map(async (photo) => ({
        index: photo.index,
        jpegBase64: Buffer.from(await download(sized(photo.baseUrl, 512))).toString("base64"),
        words: photo.words.slice(0, 4000),
        date: photo.date,
      })),
    );
    const suggestions = await suggestForPhotos(db, inputs, await placeContext(db), lang, viewer.id);
    return { ok: true, suggestions };
  } catch (error) {
    return { ok: false, error: error instanceof AiError ? error.message : "failed" };
  }
}


/**
 * Days away from home suggested as one trip on "To review" (lib/trips.ts): kept as one trip with
 * its name (written in the other languages afterwards, as with nameEvent), or marked as not a trip
 * (null), or the mark taken back (an empty name). Kept under the trip's first day.
 */
export async function markTrip(day: string, title: string | null): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false };
  const db = await getDb();
  if (title !== null && !title.trim()) {
    await db.delete(eventTitles).where(and(eq(eventTitles.day, day), inArray(eventTitles.kind, ["trip", "not_trip"])));
    refresh();
    return { ok: true };
  }
  const clean = title === null ? "" : title.replace(/\s+/g, " ").trim().slice(0, 80);
  const row = { title: clean, names: {}, source: title === null ? "none" : "member", kind: title === null ? "not_trip" : "trip", updatedBy: viewer.id, updatedAt: new Date() };
  await db.insert(eventTitles).values({ day, ...row }).onConflictDoUpdate({ target: eventTitles.day, set: row });
  if (clean) {
    after(async () => {
      try {
        if (!aiEnabled()) return;
        const named = await nameEvents(db, [{ key: day, given: clean, from: day, to: day, place: null, words: [] }], await placeContext(db), viewer.id);
        if (named[0]) await db.update(eventTitles).set({ names: named[0].names }).where(and(eq(eventTitles.day, day), eq(eventTitles.title, clean)));
      } catch (error) {
        console.error("[trips] naming failed:", error instanceof Error ? error.message : "unknown");
      }
    });
  }
  refresh();
  return { ok: true };
}

/**
 * Any member may name days that belong together on the timeline (lib/events.ts): a trip, a
 * wedding. The name is kept under the group's first day (or the day its name is already kept
 * under) and written in the other languages after the page has gone out. An empty name removes it.
 */
export async function nameEvent(day: string, title: string): Promise<{ ok: boolean }> {
  const result = await nameEventQuietly(day, title);
  if (result.ok) refresh();
  return result;
}

/**
 * Naming days without reloading the page that asked (the long "To review" list, where a reload
 * of everything kept every button waiting): the next page opened shows the name.
 */
export async function nameEventQuietly(day: string, title: string, until?: string): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false };
  const clean = title.replace(/\s+/g, " ").trim().slice(0, 80);
  const db = await getDb();
  if (!clean) {
    await db.delete(eventTitles).where(eq(eventTitles.day, day));
    return { ok: true };
  }
  // The last day of days named together (an event from a chat), so their group ends there.
  const last = typeof until === "string" && /^\d{4}-\d{2}-\d{2}$/.test(until) && until > day ? { until } : {};
  const row = { title: clean, names: {}, source: "member", updatedBy: viewer.id, updatedAt: new Date(), ...last };
  await db.insert(eventTitles).values({ day, ...row }).onConflictDoUpdate({ target: eventTitles.day, set: row });
  after(async () => {
    try {
      if (!aiEnabled()) return;
      const named = await nameEvents(db, [{ key: day, given: clean, from: day, to: day, place: null, words: [] }], await placeContext(db), viewer.id);
      if (named[0]) await db.update(eventTitles).set({ names: named[0].names }).where(and(eq(eventTitles.day, day), eq(eventTitles.title, clean)));
    } catch (error) {
      console.error("[events] naming failed:", error instanceof Error ? error.message : "unknown");
    }
  });
  return { ok: true };
}

/** Which AI runs this place (admins): among the providers whose key is set. */
export async function setAiProvider(provider: string): Promise<void> {
  await requireAdmin();
  const { availableProviders } = await import("@/lib/ai");
  if (provider !== "claude" && provider !== "openai") return;
  if (!availableProviders().includes(provider)) return;
  const db = await getDb();
  await db.update(settings).set({ aiProvider: provider, updatedAt: new Date() }).where(eq(settings.id, 1));
  refresh();
}


// ---------------------------------------------------------------------------------------------
// Slideshows: any member makes one, private at first; its maker decides who sees it (only them,
// members they choose, or everyone) and who may change it (lib/slideshows.ts, showAccess).

async function editableShow(db: Db, viewer: Viewer, id: string): Promise<boolean> {
  const rows = await db
    .select({ id: slideshows.id, createdBy: slideshows.createdBy, visibility: slideshows.visibility })
    .from(slideshows)
    .where(eq(slideshows.id, id))
    .limit(1);
  return !!rows[0] && (await showAccess(db, rows[0], viewer)).edit;
}

/** A memory as the AI sees it for a slideshow: its date, kind, words, people, place and the note of what is seen. */
function showMemory(card: MemoryCard): ShowMemory {
  return {
    id: card.id,
    kind: card.kind === "story" ? "story" : "photo",
    date: card.year ? [card.year, card.month, card.day].filter(Boolean).join("-") : null,
    words: [card.title, card.text].filter(Boolean).join(" · "),
    people: card.people.map((person) => person.name),
    place: card.placeName,
    seen: card.aiNote,
  };
}

/**
 * Ideas from the AI for a slideshow (lib/ai, suggestForShow): memories to add with a few words why,
 * an order that tells its story, a title. For whoever may change it; nothing changes until they
 * take an idea in the editor. The memories go to the AI as their dates, names, words and the short
 * note of what is visible, never the photos themselves; at most 500, those closest to its slides first.
 */
export async function suggestShow(showId: string, lang: Lang): Promise<{ ok: true; ideas: ShowIdeas } | { ok: false; error: string }> {
  const viewer = await requireArchive();
  if (!aiEnabled()) return { ok: false, error: "off" };
  if (!isLang(lang)) return { ok: false, error: "invalid" };
  const db = await getDb();
  const found = await getShow(db, showId);
  if (!found || !(await showAccess(db, found.show, viewer)).edit) return { ok: false, error: "invalid" };
  const slides = found.slides.map((slide) => showMemory(slide.card));
  const inShow = new Set(slides.map((slide) => slide.id));
  const names = new Set(slides.flatMap((slide) => slide.people));
  const placesIn = new Set(slides.map((slide) => slide.place).filter(Boolean));
  const candidates = (await slideCandidates(db))
    .filter((card) => !inShow.has(card.id))
    .map(showMemory)
    .map((memory) => ({ memory, score: memory.people.filter((name) => names.has(name)).length * 2 + (memory.place && placesIn.has(memory.place) ? 1 : 0) + (memory.words ? 1 : 0) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 500)
    .map((entry) => entry.memory);
  try {
    const ideas = await suggestForShow(db, { title: found.show.title, slides, candidates }, await placeContext(db), lang, viewer.id);
    return { ok: true, ideas };
  } catch (error) {
    return { ok: false, error: error instanceof AiError ? error.message : "failed" };
  }
}

/**
 * Fills a slideshow to a length: the AI chooses photos to add around the slides the editor has now
 * (saved or not). For whoever may change it; nothing is saved until they save. The photos go to the
 * AI as their dates, names, words and the note of what is seen, never the photos themselves; at most
 * 600, spread over the years (lib/show-fill.ts). When the AI chooses fewer, the next ones of that
 * spread make up the rest, so the slideshow reaches its length.
 */
export async function fillShow(input: unknown): Promise<{ ok: true; ids: string[] } | { ok: false; error: string }> {
  const viewer = await requireArchive();
  if (!aiEnabled()) return { ok: false, error: "off" };
  const parsed = z
    .object({
      id: z.string().max(20),
      slideIds: z.array(z.string().regex(/^[a-z0-9]{8,20}$/)).max(500),
      count: z.number().int().min(1).max(500),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const db = await getDb();
  const found = await getShow(db, parsed.data.id);
  if (!found || !(await showAccess(db, found.show, viewer)).edit) return { ok: false, error: "invalid" };
  const inShow = new Set(parsed.data.slideIds);
  const count = Math.min(parsed.data.count, 500 - inShow.size);
  if (count <= 0) return { ok: true, ids: [] };
  const cards = await slideCandidates(db);
  const byId = new Map(cards.map((card) => [card.id, card]));
  const slides = [...inShow].flatMap((id) => {
    const card = byId.get(id);
    return card ? [showMemory(card)] : [];
  });
  const spread = spreadOverYears(
    cards
      .filter((card) => card.kind === "photo" && card.fullPath && !inShow.has(card.id))
      .map((card) => ({
        id: card.id,
        card,
        year: card.year,
        day: card.year && card.month && card.day ? `${card.year}-${card.month}-${card.day}` : null,
        score: photoScore(card),
      })),
    Math.min(600, Math.max(300, count * 3)),
  );
  if (!spread.length) return { ok: true, ids: [] };
  try {
    const picked = await fillForShow(
      db,
      { title: found.show.title, slides, candidates: spread.map((entry) => showMemory(entry.card)), count },
      await placeContext(db),
      viewer.id,
    );
    const chosen = new Set(picked);
    return { ok: true, ids: [...picked, ...spread.map((entry) => entry.id).filter((id) => !chosen.has(id))].slice(0, count) };
  } catch (error) {
    return { ok: false, error: error instanceof AiError ? error.message : "failed" };
  }
}

/** Who sees a slideshow: only its maker, the members they choose, or everyone. Only its maker decides. */
export async function setShowAccess(input: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = z
    .object({ id: z.string().max(20), visibility: z.enum(["private", "chosen", "all"]), memberIds: z.array(z.string().max(40)).max(200) })
    .safeParse(input);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const rows = await db
    .select({ id: slideshows.id, createdBy: slideshows.createdBy, visibility: slideshows.visibility })
    .from(slideshows)
    .where(eq(slideshows.id, parsed.data.id))
    .limit(1);
  if (!rows[0] || !(await showAccess(db, rows[0], viewer)).owner) return { ok: false };
  const wanted = parsed.data.memberIds.filter((memberId) => memberId !== viewer.id);
  const known = wanted.length
    ? (await db.select({ id: members.id }).from(members).where(and(inArray(members.id, wanted), isNull(members.revokedAt)))).map((row) => row.id)
    : [];
  await db.update(slideshows).set({ visibility: parsed.data.visibility, updatedAt: new Date() }).where(eq(slideshows.id, parsed.data.id));
  await db.delete(slideshowPeople).where(eq(slideshowPeople.slideshowId, parsed.data.id));
  if (parsed.data.visibility === "chosen" && known.length) {
    await db.insert(slideshowPeople).values(known.map((memberId) => ({ slideshowId: parsed.data.id, memberId })));
  }
  refresh();
  return { ok: true };
}

/** A new slideshow, empty or with the given memories (a year, a month, a person). Opens its editor. */
export async function createShow(title: string, memoryIds: string[] = []): Promise<void> {
  const viewer = await requireArchive();
  const db = await getDb();
  const id = newId();
  await db.insert(slideshows).values({ id, title: title.trim().slice(0, 120) || "—", createdBy: viewer.id });
  const ids = z.array(z.string().regex(/^[a-z0-9]{8,20}$/)).max(500).safeParse(memoryIds);
  if (ids.success && ids.data.length) {
    const known = await db
      .select({ id: memories.id })
      .from(memories)
      .where(and(SHOWN, inArray(memories.id, ids.data), inArray(memories.kind, ["photo", "story"])));
    const allowed = new Set(known.map((row) => row.id));
    const ordered = [...new Set(ids.data)].filter((memoryId) => allowed.has(memoryId));
    if (ordered.length) {
      await db.insert(slideshowItems).values(ordered.map((memoryId, position) => ({ slideshowId: id, memoryId, position })));
    }
  }
  refresh();
  redirect(`/shows/${id}`);
}

const showSave = z.object({
  id: z.string().max(20),
  title: text(120).min(1),
  seconds: z.number().int().min(2).max(60),
  showWords: z.boolean(),
  showDates: z.boolean(),
  motion: z.boolean(),
  /** Live photos and kept videos move for a few seconds (lib/show-movement.ts); false: photos only. */
  movement: z.boolean().optional(),
  /** The closing card after the last slide; false: it ends with the last slide. */
  endCard: z.boolean().optional(),
  slides: z
    .array(z.object({ memoryId: z.string().regex(/^[a-z0-9]{8,20}$/), caption: z.string().max(2000).nullable() }))
    .max(500),
  /** Words on the opening card, and the place's main photo beside them. */
  opening: z.string().max(600).optional(),
  openingPhoto: z.boolean().optional(),
  /** The slides pinned first and last (they must be among the slides). */
  first: z.string().max(20).nullable().optional(),
  last: z.string().max(20).nullable().optional(),
});

/** Saves the whole slideshow: its settings and its slides, in order. */
export async function saveShow(input: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = showSave.safeParse(input);
  if (!parsed.success) return { ok: false };
  const data = parsed.data;
  const db = await getDb();
  if (!(await editableShow(db, viewer, data.id))) return { ok: false };
  const seen = new Set<string>();
  const unique = data.slides.filter((slide) => !seen.has(slide.memoryId) && seen.add(slide.memoryId));
  const known = unique.length
    ? await db
        .select({ id: memories.id })
        .from(memories)
        .where(inArray(memories.id, unique.map((slide) => slide.memoryId)))
    : [];
  const allowed = new Set(known.map((row) => row.id));
  // The pinned ones stand first and last, whatever order came. The same one pinned at both ends is
  // kept once, first; the player closes the show with it again (lib/player-slides.ts).
  const first = data.first && allowed.has(data.first) ? data.first : null;
  const last = data.last && allowed.has(data.last) ? data.last : null;
  const kept = unique.filter((slide) => allowed.has(slide.memoryId));
  const slides = [
    ...kept.filter((slide) => slide.memoryId === first),
    ...kept.filter((slide) => slide.memoryId !== first && slide.memoryId !== last),
    ...(last !== first ? kept.filter((slide) => slide.memoryId === last) : []),
  ];
  const opening = data.opening?.trim() ? data.opening.trim() : null;
  await db
    .update(slideshows)
    .set({
      title: data.title,
      seconds: data.seconds,
      showWords: data.showWords,
      showDates: data.showDates,
      motion: data.motion,
      ...(data.movement !== undefined && { movement: data.movement }),
      ...(data.endCard !== undefined && { endCard: data.endCard }),
      ...(data.opening !== undefined && { opening }),
      ...(data.openingPhoto !== undefined && { openingPhoto: data.openingPhoto }),
      ...(data.first !== undefined && { firstId: first }),
      ...(data.last !== undefined && { lastId: last }),
      updatedAt: new Date(),
    })
    .where(eq(slideshows.id, data.id));
  await db.delete(slideshowItems).where(eq(slideshowItems.slideshowId, data.id));
  if (slides.length) {
    const rows = slides
      .map((slide, position) => ({
        slideshowId: data.id,
        memoryId: slide.memoryId,
        position,
        caption: slide.caption?.trim() ? slide.caption.trim() : null,
      }));
    if (rows.length) await db.insert(slideshowItems).values(rows);
  }
  refresh();
  return { ok: true };
}

export async function deleteShow(id: string): Promise<void> {
  const viewer = await requireArchive();
  const db = await getDb();
  if (!(await editableShow(db, viewer, id))) return;
  await db.delete(slideshows).where(eq(slideshows.id, id));
  refresh();
  redirect("/shows");
}

/** "Not me": this device forgets the request to come in that someone else made on it. */
export async function forgetRequest(): Promise<void> {
  (await cookies()).delete(REQUEST_COOKIE);
  redirect("/signin");
}
