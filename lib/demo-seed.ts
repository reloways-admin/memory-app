import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Db } from "@/lib/db/client";
import {
  accessRequests,
  comments,
  eventTitles,
  faces,
  faceScans,
  hearts,
  members,
  memories,
  memoryPeople,
  notes,
  people,
  places,
  settings,
  slideshowItems,
  slideshows,
  translations,
} from "@/lib/db/schema";
import { parseDate } from "@/lib/dates";
import { guessLang } from "@/lib/lang-guess";
import { hashText } from "@/lib/translate";
import { hashToken } from "@/lib/ids";
import type { Calm } from "@/lib/calm";
import type { ThreadItem } from "@/lib/thread";
import { DEMO } from "@/demo/content";
// Bundled with the code (not read from disk): a reset runs on any page, where the demo's files are not.
import SOUNDS from "@/demo/audio/sounds.json";
import FACES from "@/demo/faces.json";

/**
 * The demo place (demo/content.ts), written into an empty database: by `npm run demo` on your own
 * computer, and by the public demo when it starts and every hour after (lib/demo-reset.ts).
 * The files (photos and the soft tones that stand in for voices) are stored once, apart
 * (storeDemoFiles); the rows only point at them.
 */

type Tr = Partial<Record<"de" | "en" | "he", string>>;

/** One memory of the demo, as demo/content.ts writes it. */
export type DemoMemory = {
  id: string;
  kind?: "photo" | "story" | "audio" | "chat";
  photo?: string;
  /** The photo's size, when not the drawn pictures' 2048 × 1536. */
  size?: [number, number];
  audio?: string;
  own?: boolean;
  title?: string | null;
  date: string | null;
  approx?: boolean;
  place: string | null;
  people: string[];
  by: string;
  text: string;
  /** The selection (lib/calm.ts), "hidden" from the family, kept "onlyFor" a few. */
  calm?: Calm;
  hidden?: boolean;
  onlyFor?: string[];
  /** A photo of a printed photo, so the family can be asked which year it is (/years). */
  reprint?: boolean;
  /** A conversation from a chat (lib/thread.ts). */
  chatApp?: "whatsapp" | "telegram";
  chatName?: string;
  thread?: ThreadItem[];
  transcript?: string;
  /** The public demo's prepared year for a photo without a date (lib/ai/demo.ts). */
  guess?: number;
  /** Its words in the other languages (prepared; the demo's AI never makes them up). */
  tr?: { title?: Tr; text?: Tr; transcript?: Tr; messages?: Tr[] };
};

const PHOTOS = path.join(process.cwd(), "demo", "photos");
const AUDIO = path.join(process.cwd(), "demo", "audio");

/** Where the demo's invitation photo is kept (app/p/[file] serves it without signing in). */
export const DEMO_INVITE = "m/demoinvite0001/invite.jpg";

/** The files the demo stores (target path in storage → source file), in a fixed order. */
export function demoFiles(): { target: string; source: string; type: string }[] {
  const out: { target: string; source: string; type: string }[] = [];
  if ("invite" in DEMO && DEMO.invite) out.push({ target: DEMO_INVITE, source: path.join(PHOTOS, `${DEMO.invite}.jpg`), type: "image/jpeg" });
  for (const item of DEMO.memories as DemoMemory[]) {
    if (item.photo) {
      out.push({ target: `m/${item.id}/full.jpg`, source: path.join(PHOTOS, `${item.photo}.jpg`), type: "image/jpeg" });
      out.push({ target: `m/${item.id}/thumb.jpg`, source: path.join(PHOTOS, `${item.photo}-thumb.jpg`), type: "image/jpeg" });
    }
    if (item.audio) out.push({ target: `m/${item.id}/audio.m4a`, source: path.join(AUDIO, `${item.audio}.m4a`), type: "audio/mp4" });
    for (const [index, message] of (item.thread ?? []).entries()) {
      const file = (message as ThreadItem & { file?: string }).file;
      if (file) {
        out.push({ target: `m/${item.id}/p${index}-full.jpg`, source: path.join(PHOTOS, `${file}.jpg`), type: "image/jpeg" });
        out.push({ target: `m/${item.id}/p${index}-thumb.jpg`, source: path.join(PHOTOS, `${file}-thumb.jpg`), type: "image/jpeg" });
      }
    }
  }
  return out;
}

/**
 * A fingerprint of the demo as this version ships it, its files and its content: when it changes (a
 * new version with new photos or words), the files are stored again and the place starts over with it.
 */
export function demoFilesKey(): string {
  return createHash("sha1")
    .update(demoFiles().map((file) => `${file.target}<${path.basename(file.source)}`).join("\n"))
    .update(JSON.stringify(DEMO))
    .update(JSON.stringify(FACES))
    .digest("hex");
}

/** Stores the demo's files: in Blob online (private), in the media folder on your own computer. */
export async function storeDemoFiles(): Promise<number> {
  let bytes = 0;
  for (const file of demoFiles()) {
    const body = await readFile(file.source);
    bytes += body.byteLength;
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const { put } = await import("@vercel/blob");
      await put(file.target, body, { access: "private", contentType: file.type, addRandomSuffix: false, allowOverwrite: true });
    } else {
      const { saveLocal } = await import("@/lib/storage");
      await saveLocal(file.target, body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer);
    }
  }
  return bytes;
}

/**
 * A time this many days before `now`, in the evening (18:00 UTC, about seven in Germany), and never
 * later than an hour ago: when the demo's things were added (DEMO.added and each one's `ago`).
 */
export function daysAgo(now: Date, days: number, minutes = 0): Date {
  const at = new Date(now.getTime() - days * 86_400_000);
  at.setUTCHours(18, minutes, 0, 0);
  const latest = now.getTime() - 3_600_000;
  return at.getTime() <= latest ? at : new Date(latest);
}

/**
 * When the memory at this place in DEMO.memories was added: in their order, a few on one evening,
 * the evenings spread from DEMO.added.from days ago to DEMO.added.to.
 */
export function addedAt(now: Date, index: number, total: number): Date {
  const { from, to, together } = DEMO.added;
  const evenings = Math.max(1, Math.ceil(total / together) - 1);
  const evening = Math.floor(index / together);
  return daysAgo(now, Math.round(from - ((from - to) * evening) / evenings), (index % together) * 6);
}

/** Never before what it answers: a comment or a heart comes at least an hour after its memory. */
const after = (at: Date, first: Date | undefined) => (first && at.getTime() < first.getTime() + 3_600_000 ? new Date(first.getTime() + 3_600_000) : at);

/**
 * The demo's rows, written into a database without a place yet. Everything carries a time in the
 * past (`now` less some days), so the place does not look written today and the admin's bell counts
 * only the few things of this week (lib/activity.ts unseenActivity).
 */
export async function seedDemo(db: Db, now = new Date()): Promise<{ memories: number }> {
  const sounds = SOUNDS as Record<string, { duration: number; peaks: number[] }>;
  // The place's own row (settings) is written last, below: while it is missing, every page waits
  // or goes to the door (lib/page.ts), so nobody sees a place half written (lib/demo-reset.ts).
  await db
    .insert(members)
    .values(DEMO.members.map((member) => ({ id: member.id, name: member.name, names: member.names, role: member.role, fullView: "fullView" in member ? Boolean(member.fullView) : false, lang: null })))
    .onConflictDoNothing();
  // Names come in all three languages already (lib/local-names.ts), so the demo's AI need not make them.
  await db.insert(people).values(DEMO.people.map((person) => ({ id: person.id, name: person.name, names: person.names, relation: person.relation || null, createdBy: "demoowner001" })));
  await db.insert(places).values(DEMO.places.map((place) => ({ id: place.id, name: place.name, names: place.names, createdBy: "demoowner001" })));

  const rows: (typeof memories.$inferInsert)[] = [];
  const tagged: { memoryId: string; personId: string }[] = [];
  const words: { kind: string; id: string; source: string; tr: Tr }[] = [];
  const addedOn = new Map<string, Date>();
  for (const [index, item] of (DEMO.memories as DemoMemory[]).entries()) {
    addedOn.set(item.id, addedAt(now, index, DEMO.memories.length));
    const date = parseDate(item.date ?? "", item.approx ?? false);
    const kind = item.kind ?? "photo";
    const media: Partial<typeof memories.$inferInsert> = {};
    if (kind === "photo" && item.photo) {
      const [width, height] = item.size ?? [2048, 1536];
      Object.assign(media, { fullPath: `m/${item.id}/full.jpg`, thumbPath: `m/${item.id}/thumb.jpg`, width, height });
    }
    if (kind === "audio" && item.audio) {
      const sound = sounds[item.audio];
      Object.assign(media, { audioPath: `m/${item.id}/audio.m4a`, duration: sound?.duration ?? null, peaks: sound?.peaks ?? null, ownVoice: item.own === true, transcript: item.transcript ?? null });
    }
    if (kind === "chat" && item.thread) {
      const thread = item.thread.map(({ file, ...message }: ThreadItem & { file?: string }, index) =>
        file ? { ...message, photo: { full: `m/${item.id}/p${index}-full.jpg`, thumb: `m/${item.id}/p${index}-thumb.jpg`, width: 1536, height: 1024 } } : message,
      );
      Object.assign(media, { thread, chatApp: item.chatApp ?? "whatsapp", chatName: item.chatName ?? null });
    }
    const hiddenAt = item.hidden || item.onlyFor?.length ? new Date(Date.UTC(2024, 0, 1)) : null;
    rows.push({
      id: item.id,
      kind,
      title: item.title ?? null,
      text: item.text,
      precision: date.precision,
      approx: date.approx,
      year: date.year,
      month: date.month,
      day: date.day,
      placeId: item.place,
      authorId: item.by,
      calm: item.calm ?? null,
      hiddenAt,
      hiddenBy: hiddenAt ? "demoowner001" : null,
      onlyFor: item.onlyFor?.length ? item.onlyFor : null,
      reprint: item.reprint ?? false,
      createdAt: addedOn.get(item.id),
      ...media,
    });
    for (const personId of item.people) tagged.push({ memoryId: item.id, personId });
    if (item.title && item.tr?.title) words.push({ kind: "memory.title", id: item.id, source: item.title, tr: item.tr.title });
    if (item.text && item.tr?.text) words.push({ kind: "memory.text", id: item.id, source: item.text, tr: item.tr.text });
    if (item.transcript && item.tr?.transcript) words.push({ kind: "memory.transcript", id: item.id, source: item.transcript, tr: item.tr.transcript });
    for (const [index, message] of (item.thread ?? []).entries()) {
      const tr = item.tr?.messages?.[index];
      if (message.text && tr) words.push({ kind: "memory.message", id: `${item.id}-${index}`, source: message.text, tr });
    }
  }
  for (let i = 0; i < rows.length; i += 50) await db.insert(memories).values(rows.slice(i, i + 50));
  if (tagged.length) await db.insert(memoryPeople).values(tagged).onConflictDoNothing();

  const commentRows = DEMO.comments.map((comment, index) => ({
    id: `democomment${index + 1}`,
    memoryId: comment.memory,
    memberId: comment.by,
    text: comment.text,
    createdAt: after(daysAgo(now, comment.ago, 30), addedOn.get(comment.memory)),
  }));
  if (commentRows.length) await db.insert(comments).values(commentRows);
  for (const [index, comment] of DEMO.comments.entries()) if ("tr" in comment && comment.tr) words.push({ kind: "comment", id: commentRows[index].id, source: comment.text, tr: comment.tr as Tr });
  if (DEMO.hearts.length) {
    await db
      .insert(hearts)
      .values(DEMO.hearts.map((heart) => ({ memoryId: heart.memory, memberId: heart.by, createdAt: after(daysAgo(now, heart.ago, 40), addedOn.get(heart.memory)) })))
      .onConflictDoNothing();
  }
  const noteRows = DEMO.notes.map((note, index) => ({ id: `demonote0${index + 1}`, memberId: note.by, text: note.text, createdAt: daysAgo(now, note.ago, 50) }));
  if (noteRows.length) await db.insert(notes).values(noteRows);
  for (const [index, note] of DEMO.notes.entries()) if ("tr" in note && note.tr) words.push({ kind: "note", id: noteRows[index].id, source: note.text, tr: note.tr as Tr });
  for (const person of DEMO.people) if ("tr" in person && person.tr && person.relation) words.push({ kind: "person.relation", id: person.id, source: person.relation, tr: person.tr as Tr });

  await db.insert(slideshows).values({ id: DEMO.slideshow.id, title: DEMO.slideshow.title, visibility: DEMO.slideshow.visibility, createdBy: "demoowner001" });
  await db.insert(slideshowItems).values(DEMO.slideshow.memories.map((memoryId, position) => ({ slideshowId: DEMO.slideshow.id, memoryId, position })));

  // The prepared words in the other languages (the demo's AI makes none up).
  const kept = words.flatMap((word) => {
    const sourceLang = guessLang(word.source) ?? "de";
    return (["de", "en", "he"] as const)
      .filter((lang) => lang !== sourceLang && word.tr[lang])
      .map((lang) => ({ kind: word.kind as never, sourceId: word.id, lang, sourceHash: hashText(word.source), sourceLang, text: word.tr[lang]! }));
  });
  for (let i = 0; i < kept.length; i += 100) await db.insert(translations).values(kept.slice(i, i + 100)).onConflictDoNothing();

  // Names kept for days that belong together, and the faces already found (demo/faces.json, when there).
  if ("events" in DEMO && Array.isArray(DEMO.events)) {
    for (const event of DEMO.events as { day: string; title: string; names?: Tr; until?: string; kind?: string }[]) {
      await db.insert(eventTitles).values({ day: event.day, title: event.title, names: event.names ?? {}, source: "member", until: event.until ?? null, kind: event.kind ?? null }).onConflictDoNothing();
    }
  }
  const found = await demoFaces();
  if (found.length) {
    // Every photo was looked at already (also those without a face), so the face job leaves them be.
    const photos = (DEMO.memories as DemoMemory[]).filter((item) => item.photo).map((item) => item.id);
    await db.insert(faceScans).values(photos.map((memoryId) => ({ memoryId, faces: found.filter((face) => face.memoryId === memoryId).length }))).onConflictDoNothing();
    for (let i = 0; i < found.length; i += 50) await db.insert(faces).values(found.slice(i, i + 50)).onConflictDoNothing();
  }

  // Someone a member suggested to invite, waiting on Manage → Requests (app/suggest). No device waits behind it.
  if ("suggestions" in DEMO && Array.isArray(DEMO.suggestions)) {
    for (const one of DEMO.suggestions as { id: string; name: string; email: string; relation: string; message: string; by: string; lang: string; ago: number }[]) {
      await db
        .insert(accessRequests)
        .values({
          id: one.id,
          name: one.name,
          email: one.email,
          relation: one.relation,
          message: one.message,
          suggestedBy: one.by,
          lang: one.lang,
          tokenHash: hashToken(`demo-suggestion-${one.id}`),
          createdAt: daysAgo(now, one.ago, 20),
        })
        .onConflictDoNothing();
    }
  }

  // Last: the place's row, with its cover, its person and the invitation's photo in one go.
  const s = DEMO.settings;
  const finish = {
    coverMemoryId: DEMO.cover,
    ...("subject" in DEMO && DEMO.subject ? { subjectPersonId: DEMO.subject as string } : {}),
    ...("invite" in DEMO && DEMO.invite ? { invitePhoto: DEMO_INVITE } : {}),
  };
  await db
    .insert(settings)
    .values({
      id: 1,
      name: s.name,
      names: s.names,
      fullName: s.fullName,
      born: s.born,
      died: s.died,
      about: s.about,
      defaultLang: s.defaultLang,
      calmOn: "calmOn" in s ? Boolean(s.calmOn) : false,
      facesOn: "facesOn" in s ? Boolean(s.facesOn) : false,
      facesAuto: "facesAuto" in s ? Boolean(s.facesAuto) : false,
      onboardingDismissed: true,
      ...finish,
    })
    .onConflictDoUpdate({ target: settings.id, set: finish });
  return { memories: rows.length };
}

type DemoFace = {
  id: string;
  memoryId: string;
  box: { x: number; y: number; w: number; h: number };
  points: number[];
  pattern: string;
  score: number | null;
  personId: string | null;
  auto: boolean;
  /** Who named it by hand (a demo member); none for what the site named by itself (auto). */
  namedBy?: string | null;
  /** Unknown faces the site saw in several photos, asked about once ("Who is this?", lib/face-sweep.ts). */
  groupId?: string | null;
};

/**
 * The faces found on the demo's photos, kept with the demo (demo/faces.json), so finding faces works
 * from the start: Ruth named by hand where she is alone on a photo, then one pass of the site
 * (lib/face-sweep.ts) as it was when the file was made: her face named by itself on more photos, and
 * the unknown faces grouped. So "Faces to confirm" has something in each of its steps.
 */
async function demoFaces(): Promise<DemoFace[]> {
  return FACES as DemoFace[];
}
