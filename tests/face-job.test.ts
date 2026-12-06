import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// The job reads photos from a folder of its own here (lib/storage.ts reads MEDIA_DIR when loaded).
vi.hoisted(() => {
  process.env.MEDIA_DIR = `${process.env.TMPDIR ?? "/tmp"}/face-job-test-${process.pid}`;
});

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { faceScans, faces, facesFirst, faceWaits, members, memories, people, settings } from "@/lib/db/schema";
import { deleteAllFaces, faceProgress, forgetFacesOf, knownFaces, scanFaces } from "@/lib/face-job";
import { encodePattern } from "@/lib/face-model";

let db: Db;
const order: string[] = [];

const unit = (axis: number) => {
  const pattern = new Float32Array(512);
  pattern[axis] = 1;
  return pattern;
};

/** A face model stand-in: one face per photo, at the spot written in the file, with a pattern for its person. */
async function look(file: Buffer) {
  const [photo, person, x] = file.toString().split(",");
  order.push(photo);
  return [{ box: { x: Number(x), y: 0.1, w: 0.2, h: 0.2 }, points: [], score: 0.95, pattern: unit(person === "a" ? 0 : 1) }];
}

function photo(id: string, content?: string) {
  if (content !== undefined) {
    mkdirSync(path.join(process.env.MEDIA_DIR!, "m", id), { recursive: true });
    writeFileSync(path.join(process.env.MEDIA_DIR!, "m", id, "full.jpg"), content);
  }
  return { id, kind: "photo" as const, text: "", precision: "none" as const, approx: false, fullPath: `m/${id}/full.jpg`, thumbPath: `m/${id}/thumb.jpg` };
}

beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(settings).values({ id: 1, name: "Karl", facesOn: true });
  await db.insert(members).values({ id: "member001", name: "Ruth", role: "owner" });
  await db.insert(people).values([
    { id: "persona1", name: "Anna" },
    { id: "personb1", name: "Daniel" },
  ]);
  await db.insert(memories).values([
    photo("photo001", "photo001,a,0.5"),
    photo("photo002", "photo002,b,0.1"),
    photo("photo003", "photo003,a,0.1"),
    photo("photo004"),
    photo("photo005", "photo005,b,0.3"),
    { id: "story001", kind: "story", text: "Im Garten", precision: "none", approx: false },
  ]);
  // Photo 3 has Anna's face named on the first model's face, which the second didn't find: no pattern yet.
  await db.insert(faces).values({ id: "named003", memoryId: "photo003", personId: "persona1", box: { x: 0.12, y: 0.1, w: 0.2, h: 0.2 }, pattern: null, score: 0.9, namedBy: "member001" });
});

describe("looking for faces behind the scenes", () => {
  it("looks at every photo once, those with named faces first, and notes the ones it can't read", async () => {
    const result = await scanFaces(db, 60_000, look);
    expect(result).toEqual({ looked: 5, faces: 4, left: 0 });
    expect(order[0]).toBe("photo003");
    const missing = await db.select().from(faceScans).where(eq(faceScans.memoryId, "photo004"));
    expect(missing[0]).toMatchObject({ faces: 0, error: "missing" });
    expect(await faceProgress(db)).toMatchObject({ photos: 5, looked: 5, faces: 4, failed: 1 });
  });

  it("gives a named face without a pattern the pattern of the face found at its spot, and keeps its name", async () => {
    const onPhoto3 = await db.select().from(faces).where(eq(faces.memoryId, "photo003"));
    expect(onPhoto3).toHaveLength(1);
    expect(onPhoto3[0]).toMatchObject({ id: "named003", personId: "persona1" });
    expect(onPhoto3[0].pattern).toBe(encodePattern(unit(0)));
  });

  it("does nothing more once all are looked at", async () => {
    expect(await scanFaces(db, 60_000, look)).toEqual({ looked: 0, faces: 0, left: 0 });
  });

  it("finishes a look that was cut off after its faces were kept, and looks again at one cut off before", async () => {
    const long = new Date(Date.now() - 60 * 60 * 1000);
    await db.delete(faceScans).where(sql`${faceScans.memoryId} in ('photo001', 'photo002', 'photo005')`);
    await db.delete(faces).where(eq(faces.memoryId, "photo002"));
    await db.update(faces).set({ createdAt: new Date() }).where(eq(faces.memoryId, "photo001"));
    await db.insert(faceScans).values([
      // Photo 1: its face was kept after the look began. Photo 2: nothing was kept. Photo 5: being looked at now.
      { memoryId: "photo001", faces: -1, createdAt: long },
      { memoryId: "photo002", faces: -1, createdAt: long },
      { memoryId: "photo005", faces: -1 },
    ]);
    order.length = 0;
    const result = await scanFaces(db, 60_000, look);
    expect(order).toEqual(["photo002"]);
    expect(result.looked).toBe(1);
    expect((await db.select().from(faceScans).where(eq(faceScans.memoryId, "photo001")))[0].faces).toBe(1);
    expect(await db.select().from(faces).where(eq(faces.memoryId, "photo002"))).toHaveLength(1);
  });

  it("knows each findable person by the faces named by hand, not by what the site named alone", async () => {
    await db.update(faces).set({ personId: "personb1", namedBy: "member001" }).where(eq(faces.memoryId, "photo002"));
    await db.update(faces).set({ personId: "personb1", auto: true }).where(eq(faces.memoryId, "photo005"));
    const known = await knownFaces(db);
    expect([...known.keys()].sort()).toEqual(["persona1", "personb1"]);
    expect(known.get("persona1")).toHaveLength(1);
    expect(known.get("personb1")).toHaveLength(1);
    await db.update(people).set({ faceOptOut: true }).where(eq(people.id, "personb1"));
    expect([...(await knownFaces(db)).keys()]).toEqual(["persona1"]);
    await db.update(people).set({ faceOptOut: false }).where(eq(people.id, "personb1"));
  });

  it("forgets someone who asked not to be found, the first model's faces of them too", async () => {
    await db.insert(facesFirst).values({ id: "first001", memoryId: "photo002", personId: "personb1", box: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, pattern: [0.1] });
    await forgetFacesOf(db, "personb1");
    expect(await db.select().from(faces).where(eq(faces.personId, "personb1"))).toEqual([]);
    expect(await db.select().from(facesFirst)).toEqual([]);
    expect((await db.select().from(faces)).length).toBeGreaterThan(0);
  });

  it("deletes everything when faces are turned off, and does nothing while they are off", async () => {
    await db.insert(faceWaits).values({ id: "wait0001", uploadId: "upload01", memberId: "member001", box: { x: 0, y: 0, w: 0.1, h: 0.1 }, points: [], score: 0.9, pattern: "" });
    await deleteAllFaces(db);
    expect(await db.select().from(faces)).toEqual([]);
    expect(await db.select().from(faceScans)).toEqual([]);
    expect(await db.select().from(faceWaits)).toEqual([]);
    await db.update(settings).set({ facesOn: false });
    expect(await scanFaces(db, 60_000, look)).toEqual({ off: true, looked: 0, faces: 0, left: 0 });
  });
});
