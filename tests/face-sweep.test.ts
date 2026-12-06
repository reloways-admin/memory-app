import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { and, eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { faces, facesNot, members, memories, memoryPeople, people, settings } from "@/lib/db/schema";
import { encodePattern } from "@/lib/face-model";
import { groupList, groupSample, nameGroupFaces, sweepFaces } from "@/lib/face-sweep";
import { AUTO_AFTER } from "@/lib/faces";

let db: Db;

/** A pattern of length 1 a little off the direction `base`. */
const near = (base: number, k: number, d = 0.05) => {
  const out = new Float32Array(512);
  out[base] = 1 - d;
  out[k] = Math.sqrt(1 - (1 - d) ** 2);
  return out;
};
const photo = (id: string) => ({ id, kind: "photo" as const, text: "", precision: "none" as const, approx: false, fullPath: `m/${id}/full.jpg`, thumbPath: `m/${id}/thumb.jpg`, width: 1000, height: 800 });
const face = (id: string, memoryId: string, pattern: Float32Array, personId: string | null = null) => ({ id, memoryId, box: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, pattern: encodePattern(pattern), score: 0.9, personId, namedBy: personId ? "member001" : null });

beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(settings).values({ id: 1, name: "Karl", facesOn: true });
  await db.insert(members).values({ id: "member001", name: "Ruth", role: "owner" });
  await db.insert(people).values([
    { id: "personanna", name: "Anna" },
    { id: "personpaul", name: "Daniel" },
  ]);
  // Anna named by hand on ten photos (direction 0).
  const annaPhotos = Array.from({ length: AUTO_AFTER }, (_, i) => `annaph${String(i).padStart(3, "0")}`);
  await db.insert(memories).values(annaPhotos.map(photo));
  await db.insert(faces).values(annaPhotos.map((memoryId, i) => face(`annaface${i}`, memoryId, near(0, 10 + i), "personanna")));
  // New photos: two of Anna not named yet, one said not to be Anna, and four of a stranger (direction 3).
  await db.insert(memories).values(["newph001", "newph002", "newph003", "unkph001", "unkph002", "unkph003", "unkph004"].map(photo));
  await db.insert(faces).values([
    face("open0001", "newph001", near(0, 40, 0.1)),
    face("open0002", "newph002", near(0, 41, 0.1)),
    face("open0003", "newph003", near(0, 42, 0.1)),
    face("unk00001", "unkph001", near(3, 50)),
    face("unk00002", "unkph002", near(3, 51)),
    face("unk00003", "unkph003", near(3, 52)),
    face("unk00004", "unkph004", near(3, 53)),
  ]);
  await db.insert(facesNot).values({ faceId: "open0003", personId: "personanna" });
});

describe("the pass over all faces", () => {
  it("names nobody by itself until an admin lets it, but groups unknown faces", async () => {
    const result = await sweepFaces(db);
    expect(result).toMatchObject({ swept: true, named: 0, groups: 1 });
    expect((await db.select().from(faces).where(eq(faces.id, "open0001")))[0].personId).toBeNull();
    expect(await groupList(db)).toEqual([{ groupId: "unk00001", photos: 4 }]);
  });

  it("does nothing again while nothing changed", async () => {
    expect(await sweepFaces(db)).toEqual({ swept: false, named: 0, freed: 0, groups: 0 });
  });

  it("once let, names the people it is sure of as not checked yet, never a face said not to be them", async () => {
    await db.update(settings).set({ facesAuto: true });
    const result = await sweepFaces(db);
    expect(result.named).toBe(2);
    const named = await db.select().from(faces).where(eq(faces.auto, true));
    expect(named.map((row) => row.id).sort()).toEqual(["open0001", "open0002"]);
    expect(named.every((row) => row.personId === "personanna" && row.namedBy === null && row.addedWho === true)).toBe(true);
    expect((await db.select().from(faces).where(eq(faces.id, "open0003")))[0].personId).toBeNull();
    expect(await db.select().from(memoryPeople).where(and(eq(memoryPeople.personId, "personanna"), eq(memoryPeople.memoryId, "newph001")))).toHaveLength(1);
  });

  it("names a group in one go: the faces seen by hand, the rest as not checked, the untapped ones as not them", async () => {
    const sample = await groupSample(db, "unk00001", 3);
    expect(sample).toHaveLength(3);
    const seen = sample.map((item) => item.faceId).filter((id) => id !== "unk00002");
    const named = await nameGroupFaces(db, "unk00001", "personpaul", seen, ["unk00002"], "member001");
    expect(named).toBe(3);
    const rows = await db.select().from(faces).where(eq(faces.personId, "personpaul"));
    expect(rows.map((row) => row.id).sort()).toEqual(["unk00001", "unk00003", "unk00004"]);
    expect(rows.filter((row) => !row.auto).map((row) => row.id).sort()).toEqual(seen.sort());
    expect(rows.every((row) => row.groupId === null && row.namedBy === "member001")).toBe(true);
    expect(await db.select().from(facesNot).where(eq(facesNot.faceId, "unk00002"))).toHaveLength(1);
    expect((await db.select().from(memoryPeople).where(eq(memoryPeople.personId, "personpaul"))).length).toBe(3);
    expect(await groupList(db)).toEqual([]);
  });

  it("looks at its own names again: one no longer sure is taken back, and whoever it took off that photo comes back", async () => {
    const { peopleNotIn } = await import("@/lib/db/schema");
    // A face named by hand for Daniel, just like the one the site named Anna on photo 1: that one isn't sure any more.
    await db.insert(memories).values(photo("paulph01"));
    await db.insert(faces).values(face("paulhand", "paulph01", near(0, 40, 0.1), "personpaul"));
    await db.insert(peopleNotIn).values({ memoryId: "newph001", personId: "personpaul", bySite: true });
    const result = await sweepFaces(db);
    expect(result).toMatchObject({ swept: true, freed: 1 });
    expect((await db.select().from(faces).where(eq(faces.id, "open0001")))[0]).toMatchObject({ personId: null, auto: false });
    expect((await db.select().from(faces).where(eq(faces.id, "open0002")))[0]).toMatchObject({ personId: "personanna", auto: true });
    const who = await db.select().from(memoryPeople).where(eq(memoryPeople.memoryId, "newph001"));
    expect(who.map((row) => row.personId)).toEqual(["personpaul"]);
    expect(await db.select().from(peopleNotIn).where(eq(peopleNotIn.memoryId, "newph001"))).toEqual([]);
  });
});
