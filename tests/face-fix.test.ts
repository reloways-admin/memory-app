import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { faceScans, faces, memories, memoryPeople, people, peopleNotIn } from "@/lib/db/schema";
import { photosNotFound, putBack, takeOff } from "@/lib/face-fix";
import { encodePattern } from "@/lib/face-model";

let db: Db;

/** A pattern of length 1 a little off the direction `base`. */
const near = (base: number, k: number, d = 0.05) => {
  const out = new Float32Array(512);
  out[base] = 1 - d;
  out[k] = Math.sqrt(1 - (1 - d) ** 2);
  return out;
};
// Paul's faces named by hand (elsewhere): around direction 0. A stranger: direction 5.
const theirs = [near(0, 10), near(0, 11), near(0, 12)];

const photo = (id: string) => ({ id, kind: "photo" as const, text: "", precision: "none" as const, approx: false, fullPath: `m/${id}/full.jpg`, thumbPath: `m/${id}/thumb.jpg` });
const face = (id: string, memoryId: string, pattern: Float32Array, personId: string | null = null) => ({ id, memoryId, box: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, pattern: encodePattern(pattern), score: 0.9, personId });

beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(people).values([
    { id: "personpaul", name: "Daniel" },
    { id: "personanna", name: "Anna" },
  ]);
  // An upload that put Paul "for all" on five photos.
  await db.insert(memories).values(["photo001", "photo002", "photo003", "photo004", "photo005"].map(photo));
  await db.insert(memoryPeople).values([...["photo001", "photo002", "photo003", "photo004", "photo005"].map((memoryId) => ({ memoryId, personId: "personpaul" })), { memoryId: "photo005", personId: "personanna" }]);
  await db.insert(faces).values([
    face("face0001", "photo001", near(5, 20)), // a stranger only: Paul isn't found
    face("face0002", "photo002", near(0, 21, 0.1)), // a face like Paul's, not named: he may be there
    face("face0003", "photo003", near(5, 22), "personpaul"), // named Paul by hand
    face("face0004", "photo005", near(5, 23)), // a stranger only, and Anna named too
    face("face0005", "photo005", near(6, 24), "personanna"),
  ]);
  // Photo 4 has no face found at all (a landscape, or Paul from behind).
  await db.insert(faceScans).values([
    { memoryId: "photo001", faces: 1 },
    { memoryId: "photo002", faces: 1 },
    { memoryId: "photo003", faces: 1 },
    { memoryId: "photo004", faces: 0 },
    { memoryId: "photo005", faces: 2 },
  ]);
});

describe("putting “Who's in it” right by the faces", () => {
  it("lists the photos with faces where none is theirs or like theirs", async () => {
    const list = await photosNotFound(db, "personpaul", theirs);
    expect(list.map((item) => item.memoryId)).toEqual(["photo001", "photo005"]);
    expect(list[0].thumb).toBe("m/photo001/thumb.jpg");
  });

  it("knows nothing without their faces", async () => {
    expect(await photosNotFound(db, "personpaul", [])).toEqual([]);
  });

  it("takes them off, remembers it, never where a face is named for them, and can undo it", async () => {
    const taken = await takeOff(db, "personpaul", ["photo001", "photo003", "photo005"]);
    expect(taken.sort()).toEqual(["photo001", "photo005"]);
    const left = (await db.select().from(memoryPeople).where(eq(memoryPeople.personId, "personpaul"))).map((row) => row.memoryId).sort();
    expect(left).toEqual(["photo002", "photo003", "photo004"]);
    expect((await db.select().from(peopleNotIn)).map((row) => row.memoryId).sort()).toEqual(["photo001", "photo005"]);
    // Anna stays where she was.
    expect(await db.select().from(memoryPeople).where(eq(memoryPeople.personId, "personanna"))).toHaveLength(1);
    await putBack(db, "personpaul", taken);
    expect(await db.select().from(memoryPeople).where(eq(memoryPeople.personId, "personpaul"))).toHaveLength(5);
    expect(await db.select().from(peopleNotIn)).toEqual([]);
  });
});
