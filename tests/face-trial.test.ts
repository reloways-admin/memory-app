import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// The trial reads photos from a folder of its own here (lib/storage.ts reads MEDIA_DIR when loaded).
vi.hoisted(() => {
  process.env.MEDIA_DIR = `${process.env.TMPDIR ?? "/tmp"}/face-trial-test-${process.pid}`;
});

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { faceTrials, faceTrialScans, faces, memories, people, settings } from "@/lib/db/schema";
import { deleteTrials, forgetTrialFacesOf, scanTrials, trialComparison, trialProgress } from "@/lib/face-trial";

let db: Db;
const order: string[] = [];

/** A face model stand-in: one face per photo, at the spot written in the file, with a pattern for its person. */
async function look(file: Buffer) {
  const [photo, person, x] = file.toString().split(",");
  order.push(photo);
  const pattern = new Float32Array(512);
  pattern[person === "a" ? 0 : 1] = 1;
  return [{ box: { x: Number(x), y: 0.1, w: 0.2, h: 0.2 }, points: [], score: 0.95, pattern }];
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
  // Faces named by hand (the first model's): Anna on photo 3 and photo 1, Daniel on photo 2 and photo 5.
  const old = (memoryId: string, personId: string, x: number) => ({ id: `face${memoryId}`, memoryId, personId, box: { x, y: 0.1, w: 0.2, h: 0.2 }, pattern: Array.from({ length: 128 }, (_, i) => (i === (personId === "persona1" ? 0 : 1) ? 1 : 0)), score: 0.99, auto: false });
  await db.insert(faces).values([old("photo003", "persona1", 0.1), old("photo002", "personb1", 0.1), old("photo005", "personb1", 0.3), old("photo001", "persona1", 0.5)]);
});

describe("the quiet trial", () => {
  it("looks at every photo once, those with named faces first, and notes the ones it can't read", async () => {
    // Photo 1 is named too, but photo 4 has no file and photo 5 waits; only photos are looked at.
    await db.delete(faces).where(eq(faces.memoryId, "photo005"));
    const result = await scanTrials(db, 60_000, look);
    expect(result).toEqual({ looked: 5, faces: 4, left: 0 });
    expect(order.slice(0, 3).sort()).toEqual(["photo001", "photo002", "photo003"]);
    const missing = await db.select().from(faceTrialScans).where(eq(faceTrialScans.memoryId, "photo004"));
    expect(missing[0]).toMatchObject({ faces: 0, error: "missing" });
    expect(await trialProgress(db)).toMatchObject({ photos: 5, looked: 5, faces: 4, failed: 1 });
  });

  it("does nothing more once all are looked at", async () => {
    expect(await scanTrials(db, 60_000, look)).toEqual({ looked: 0, faces: 0, left: 0 });
  });

  it("looks again at a photo whose look was cut off long ago, but not at one being looked at now", async () => {
    // Photo 3's look stopped after its face was kept: that face goes before it is looked at again.
    await db.delete(faceTrialScans).where(sql`${faceTrialScans.memoryId} in ('photo003', 'photo005')`);
    await db.insert(faceTrialScans).values([
      { memoryId: "photo003", faces: -1, createdAt: new Date(Date.now() - 60 * 60 * 1000) },
      { memoryId: "photo005", faces: -1 },
    ]);
    order.length = 0;
    const result = await scanTrials(db, 60_000, look);
    expect(order).toEqual(["photo003"]);
    expect(result.looked).toBe(1);
    expect(await db.select().from(faceTrials).where(eq(faceTrials.memoryId, "photo003"))).toHaveLength(1);
  });

  it("compares both models on the faces named by hand", async () => {
    await db.update(faceTrialScans).set({ faces: 1 }).where(eq(faceTrialScans.memoryId, "photo005"));
    await db.insert(faces).values({ id: "facephoto005", memoryId: "photo005", personId: "personb1", box: { x: 0.3, y: 0.1, w: 0.2, h: 0.2 }, pattern: Array.from({ length: 128 }, (_, i) => (i === 1 ? 1 : 0)), score: 0.99, auto: false });
    const result = await trialComparison(db);
    expect(result.named).toBe(4);
    expect(result.paired).toBe(4);
    expect(result.names).toMatchObject({ persona1: "Anna", personb1: "Daniel" });
    expect(result.trial.asked).toBe(4);
    expect(result.trial.right).toBe(1);
    expect(result.old.right).toBe(1);
  });

  it("forgets the trial's faces where someone who asked not to be found was named", async () => {
    await forgetTrialFacesOf(db, "personb1");
    const left = await db.select({ memoryId: faceTrials.memoryId }).from(faceTrials);
    expect(left.map((row) => row.memoryId).sort()).toEqual(["photo001", "photo003"]);
  });

  it("deletes everything when faces are turned off, and does nothing while they are off", async () => {
    await deleteTrials(db);
    expect(await db.select().from(faceTrials)).toEqual([]);
    expect(await db.select().from(faceTrialScans)).toEqual([]);
    await db.update(settings).set({ facesOn: false });
    expect(await scanTrials(db, 60_000, look)).toEqual({ off: true, looked: 0, faces: 0, left: 0 });
  });
});
