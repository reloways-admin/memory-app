/**
 * Fills a place with the demo (demo/content.ts and demo/photos/): `npm run demo` does it in its
 * own local folders (data/demo) and opens the app there. It writes only into an empty place;
 * a place that already has content is left alone.
 * Online (DATABASE_URL and BLOB_READ_WRITE_TOKEN set) the same script fills a hosted demo.
 */
import { copyFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { getDb } from "../lib/db/client";
import {
  comments,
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
} from "../lib/db/schema";
import { parseDate } from "../lib/dates";
import { DEMO } from "../demo/content";

const PHOTOS = path.join(process.cwd(), "demo", "photos");
const AUDIO = path.join(process.cwd(), "demo", "audio");
const MEDIA = process.env.MEDIA_DIR ?? path.join(process.cwd(), "data", "media");

async function store(file: string, target: string, from = PHOTOS, contentType = "image/jpeg"): Promise<number> {
  const source = path.join(from, file);
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const { put } = await import("@vercel/blob");
    const body = await readFile(source);
    await put(target, body, { access: "private", contentType, addRandomSuffix: false, allowOverwrite: true });
    return body.byteLength;
  }
  const destination = path.join(MEDIA, target);
  await mkdir(path.dirname(destination), { recursive: true });
  await copyFile(source, destination);
  return (await readFile(destination)).byteLength;
}

async function main() {
  const db = await getDb();
  const existing = await db.select({ id: members.id }).from(members).limit(1);
  if (existing.length > 0) {
    console.log("demo: this place already has content; nothing changed.");
    return;
  }
  const { settings: s } = DEMO;
  await db.insert(settings).values({ id: 1, name: s.name, names: s.names, fullName: s.fullName, born: s.born, died: s.died, about: s.about, defaultLang: s.defaultLang });
  await db.insert(members).values(DEMO.members.map((member) => ({ ...member, lang: null })));
  await db.insert(people).values(DEMO.people.map((person) => ({ ...person, createdBy: "demoowner001" })));
  await db.insert(places).values(DEMO.places.map((place) => ({ ...place, createdBy: "demoowner001" })));

  // Each recording's length and waveform, written by demo/make_audio.py with the files.
  const sounds = JSON.parse(await readFile(path.join(AUDIO, "sounds.json"), "utf8")) as Record<string, { duration: number; peaks: number[] }>;

  for (const item of DEMO.memories) {
    const date = parseDate(item.date ?? "", "approx" in item ? item.approx : false);
    const kind = "kind" in item && (item.kind === "story" || item.kind === "audio") ? item.kind : "photo";
    let media = {};
    if (kind === "photo" && "photo" in item) {
      const full = `m/${item.id}/full.jpg`;
      const thumb = `m/${item.id}/thumb.jpg`;
      const bytes = (await store(`${item.photo}.jpg`, full)) + (await store(`${item.photo}-thumb.jpg`, thumb));
      media = { fullPath: full, thumbPath: thumb, width: 2048, height: 1536, bytes };
    }
    if (kind === "audio" && "audio" in item && item.audio) {
      const audioPath = `m/${item.id}/audio.m4a`;
      const bytes = await store(`${item.audio}.m4a`, audioPath, AUDIO, "audio/mp4");
      const sound = sounds[item.audio];
      media = { audioPath, bytes, duration: sound?.duration ?? null, peaks: sound?.peaks ?? null, ownVoice: "own" in item && item.own === true };
    }
    await db.insert(memories).values({
      id: item.id,
      kind,
      title: "title" in item ? item.title : null,
      text: item.text,
      precision: date.precision,
      approx: date.approx,
      year: date.year,
      month: date.month,
      day: date.day,
      placeId: item.place,
      authorId: item.by,
      ...media,
    });
    if (item.people.length) await db.insert(memoryPeople).values(item.people.map((personId) => ({ memoryId: item.id, personId })));
  }

  let n = 0;
  for (const comment of DEMO.comments) {
    await db.insert(comments).values({ id: `democomment${++n}`, memoryId: comment.memory, memberId: comment.by, text: comment.text });
  }
  for (const heart of DEMO.hearts) await db.insert(hearts).values({ memoryId: heart.memory, memberId: heart.by });
  n = 0;
  for (const note of DEMO.notes) await db.insert(notes).values({ id: `demonote0${++n}`, memberId: note.by, text: note.text });

  await db.insert(slideshows).values({ id: DEMO.slideshow.id, title: DEMO.slideshow.title, createdBy: "demoowner001" });
  await db.insert(slideshowItems).values(DEMO.slideshow.memories.map((memoryId, position) => ({ slideshowId: DEMO.slideshow.id, memoryId, position })));
  await db.update(settings).set({ coverMemoryId: DEMO.cover });
  console.log(`demo: ${DEMO.memories.length} memories, ${DEMO.notes.length} notes and a slideshow are in.`);
}

main().catch((error: unknown) => {
  console.error("demo: failed:", error instanceof Error ? error.message : "unknown error");
  process.exit(1);
});
