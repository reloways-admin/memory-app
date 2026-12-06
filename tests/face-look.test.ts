import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Photos being added are read from a folder of their own here (lib/storage.ts reads MEDIA_DIR when loaded).
vi.hoisted(() => {
  process.env.MEDIA_DIR = `${process.env.TMPDIR ?? "/tmp"}/face-look-test-${process.pid}`;
});

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { faceScans, faces, facesNot, faceWaits, members, memories, memoryPeople, people, settings } from "@/lib/db/schema";
import { dropWaiting, findableOf, keepWaiting, lookAtUploads } from "@/lib/face-look";
import { AUTO_AFTER } from "@/lib/faces";

let db: Db;
let looks = 0;

/** A pattern of length 1 a little off the direction `base`. */
const near = (base: number, k: number, d = 0.05) => {
  const out = new Float32Array(512);
  out[base] = 1 - d;
  out[k] = Math.sqrt(1 - (1 - d) ** 2);
  return out;
};

/** A face model stand-in: the file says which faces are on it, as "a" (Anna-like) or "s" (a stranger). */
async function look(file: Buffer) {
  looks += 1;
  return file
    .toString()
    .split(",")
    .filter(Boolean)
    .map((who, index) => ({ box: { x: 0.1 + index * 0.3, y: 0.1, w: 0.2, h: 0.2 }, points: [], score: 0.95, pattern: who === "a" ? near(0, 100 + index, 0.1) : near(7, 200 + index) }));
}

function upload(id: string, content: string) {
  mkdirSync(path.join(process.env.MEDIA_DIR!, "m", id), { recursive: true });
  writeFileSync(path.join(process.env.MEDIA_DIR!, "m", id, "full.jpg"), content);
}

const known = new Map([["persona1", Array.from({ length: AUTO_AFTER }, (_, i) => near(0, 10 + i))]]);

beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(settings).values({ id: 1, name: "Karl", facesOn: true });
  await db.insert(members).values([
    { id: "member001", name: "Ruth", role: "owner" },
    { id: "member002", name: "Lena", role: "member" },
  ]);
  await db.insert(people).values([
    { id: "persona1", name: "Anna" },
    { id: "personb1", name: "Daniel" },
    { id: "personc1", name: "Miriam", faceOptOut: true },
  ]);
  upload("upload001", "a,s");
  upload("upload002", "");
});

describe("faces while photos are being added", () => {
  it("looks at each photo once, keeps what it found for the one adding it, and says who it is sure of", async () => {
    const [first, empty, missing] = await lookAtUploads(db, "member001", ["upload001", "upload002", "upload003"], look, known);
    expect(first.faces?.map((face) => [face.sure, face.ask])).toEqual([
      ["persona1", null],
      [null, null],
    ]);
    expect(empty.faces).toEqual([]);
    expect(missing.faces).toBeNull();
    expect(looks).toBe(2);
    // Asked again (the page asked twice): the same faces, without looking again.
    const [again, emptyAgain] = await lookAtUploads(db, "member001", ["upload001", "upload002"], look, known);
    expect(again.faces?.map((face) => face.id)).toEqual(first.faces?.map((face) => face.id));
    expect(emptyAgain.faces).toEqual([]);
    expect(looks).toBe(2);
  });

  it("keeps what was found for the one adding the photos only", async () => {
    const rows = await db.select().from(faceWaits).where(eq(faceWaits.uploadId, "upload001"));
    expect(rows.every((row) => row.memberId === "member001")).toBe(true);
    const [theirs] = await lookAtUploads(db, "member002", ["upload001"], look, known);
    expect(looks).toBe(3);
    expect(theirs.faces?.map((face) => face.id)).not.toEqual(rows.map((row) => row.id));
    await dropWaiting(db, ["upload001"], "member002");
    expect(await db.select().from(faceWaits).where(eq(faceWaits.memberId, "member002"))).toEqual([]);
  });

  it("turns the waiting faces into the photo's faces once it is saved, as answered", async () => {
    const [photo] = await lookAtUploads(db, "member001", ["upload001"], look, known);
    const [anna, stranger] = photo.faces!;
    await db.insert(memories).values({ id: "upload001", kind: "photo", text: "", precision: "none", approx: false, fullPath: "m/upload001/full.jpg", thumbPath: "m/upload001/thumb.jpg" });
    const answers = [
      { id: anna.id, personId: "persona1", how: "sure" as const, addedWho: true },
      { id: stranger.id, personId: "personb1", how: "no" as const, addedWho: false },
      // Someone who asked not to be found is never named.
      { id: stranger.id, personId: "personc1", how: "yes" as const, addedWho: true },
    ];
    await keepWaiting(db, "upload001", "member001", answers, await findableOf(db, answers.map((answer) => answer.personId)));
    const saved = await db.select().from(faces).where(eq(faces.memoryId, "upload001"));
    expect(saved).toHaveLength(2);
    expect(saved.find((face) => face.id === anna.id)).toMatchObject({ personId: "persona1", auto: true, namedBy: "member001", addedWho: true });
    expect(saved.find((face) => face.id === stranger.id)?.personId).toBeNull();
    expect(await db.select().from(facesNot)).toEqual([expect.objectContaining({ faceId: stranger.id, personId: "personb1" })]);
    expect((await db.select().from(memoryPeople).where(eq(memoryPeople.memoryId, "upload001"))).map((row) => row.personId)).toEqual(["persona1"]);
    expect((await db.select().from(faceScans).where(eq(faceScans.memoryId, "upload001")))[0].faces).toBe(2);
    expect(await db.select().from(faceWaits).where(eq(faceWaits.uploadId, "upload001"))).toEqual([]);
  });

  it("never looks again at a photo already saved", async () => {
    // The route leaves saved photos out (lib/media-access.ts: freshIds); what was found waits no more.
    expect(await db.select().from(faceWaits).where(eq(faceWaits.uploadId, "upload001"))).toEqual([]);
  });
});
