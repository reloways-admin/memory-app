import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { faceScans, faces, members, memories, memoryPeople, people, peopleNotIn } from "@/lib/db/schema";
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

describe("“Who's in the photo” follows the faces", () => {
  it("lets go of those without a face once every face on the photo is named, and can bring them back", async () => {
    const { backOnPhoto, followFaces } = await import("@/lib/face-fix");
    await db.insert(memories).values(photo("mem00009"));
    await db.insert(memoryPeople).values([
      { memoryId: "mem00009", personId: "personpaul" },
      { memoryId: "mem00009", personId: "personanna" },
    ]);
    await db.insert(faces).values([face("face0091", "mem00009", near(0, 90), "personanna"), face("face0092", "mem00009", near(5, 91))]);
    // One face still unnamed: nothing changes yet.
    expect(await followFaces(db, "mem00009")).toEqual([]);
    await db.update(faces).set({ personId: "personanna" }).where(eq(faces.id, "face0092"));
    expect(await followFaces(db, "mem00009")).toEqual(["personpaul"]);
    expect((await db.select().from(memoryPeople).where(eq(memoryPeople.memoryId, "mem00009"))).map((row) => row.personId)).toEqual(["personanna"]);
    await backOnPhoto(db, "mem00009", ["personpaul"]);
    expect((await db.select().from(memoryPeople).where(eq(memoryPeople.memoryId, "mem00009"))).map((row) => row.personId).sort()).toEqual(["personanna", "personpaul"]);
  });
});

describe("behind the scenes, “Who's in the photo” follows the faces", () => {
  it("takes off names without a face where every face is named, by members or surely by the site, and shows what it took off", async () => {
    const { followAllFaces, photoStamps, siteBack, takenOffBySite } = await import("@/lib/face-fix");
    await db.insert(memories).values([photo("mem00010"), photo("mem00011"), photo("mem00012")]);
    await db.insert(memoryPeople).values([
      { memoryId: "mem00010", personId: "personpaul" },
      { memoryId: "mem00010", personId: "personanna" },
      { memoryId: "mem00011", personId: "personpaul" },
      { memoryId: "mem00011", personId: "personanna" },
      { memoryId: "mem00012", personId: "personpaul" },
      { memoryId: "mem00012", personId: "personanna" },
    ]);
    await db.insert(faces).values([
      face("face0101", "mem00010", near(0, 92), "personanna"),
      face("face0111", "mem00011", near(0, 93), "personanna"),
      face("face0121", "mem00012", near(0, 97), "personanna"),
      { ...face("face0122", "mem00012", near(7, 98)), score: 0.5 },
    ]);
    // On photos 11 and 12 the site named Anna by itself; on 12 a face too unclear to tell waits beside her.
    await db.update(faces).set({ auto: true }).where(eq(faces.id, "face0111"));
    await db.update(faces).set({ auto: true }).where(eq(faces.id, "face0121"));
    expect(await followAllFaces(db)).toBe(2);
    expect((await db.select().from(memoryPeople).where(eq(memoryPeople.memoryId, "mem00010"))).map((row) => row.personId)).toEqual(["personanna"]);
    expect((await db.select().from(memoryPeople).where(eq(memoryPeople.memoryId, "mem00011"))).map((row) => row.personId)).toEqual(["personanna"]);
    expect((await db.select().from(memoryPeople).where(eq(memoryPeople.memoryId, "mem00012"))).length).toBe(2);
    expect(await takenOffBySite(db, "mem00011")).toEqual(["personpaul"]);
    const stamps = await photoStamps(db, ["mem00010", "mem00011", "mem00012"]);
    expect(Object.fromEntries(stamps)).toEqual({ mem00010: "confirmed", mem00011: "site", mem00012: "look" });
    // The site's name on photo 11 no longer holds: whoever it took off comes back.
    expect(await siteBack(db, "mem00011")).toEqual(["personpaul"]);
    expect((await db.select().from(memoryPeople).where(eq(memoryPeople.memoryId, "mem00011"))).length).toBe(2);
    expect(await takenOffBySite(db, "mem00011")).toEqual([]);
  });
});

describe("those the faces can't show", () => {
  it("are never taken off for want of a face: an animal, someone who asked not to be found; and a member's word stands over the site's", async () => {
    const { followAllFaces, notInByHand, takenOffBySite } = await import("@/lib/face-fix");
    await db.insert(people).values([
      { id: "persondog1", name: "Bello", relation: "dog" },
      { id: "personout1", name: "Lena", faceOptOut: true },
    ]);
    await db.insert(memories).values(photo("mem00050"));
    await db.insert(memoryPeople).values([
      { memoryId: "mem00050", personId: "personanna" },
      { memoryId: "mem00050", personId: "persondog1" },
      { memoryId: "mem00050", personId: "personout1" },
      { memoryId: "mem00050", personId: "personpaul" },
    ]);
    await db.insert(faces).values(face("face0501", "mem00050", near(0, 99), "personanna"));
    await followAllFaces(db);
    expect((await db.select().from(memoryPeople).where(eq(memoryPeople.memoryId, "mem00050"))).map((row) => row.personId).sort()).toEqual(["personanna", "persondog1", "personout1"]);
    expect(await takenOffBySite(db, "mem00050")).toEqual(["personpaul"]);
    // A member then says Paul isn't in it: that stands, and the site won't bring him back.
    await notInByHand(db, [{ memoryId: "mem00050", personId: "personpaul" }]);
    expect(await takenOffBySite(db, "mem00050")).toEqual([]);
  });
});

describe("a face nobody knows", () => {
  it("holds nothing back once a member says so: the photo follows its faces and is confirmed", async () => {
    const { followFaces, photoStamps } = await import("@/lib/face-fix");
    await db.insert(memories).values(photo("mem00060"));
    await db.insert(memoryPeople).values([
      { memoryId: "mem00060", personId: "personanna" },
      { memoryId: "mem00060", personId: "personpaul" },
    ]);
    await db.insert(faces).values([face("face0601", "mem00060", near(0, 101), "personanna"), face("face0602", "mem00060", near(9, 102))]);
    // A clear face with no name: Paul may be it, so nothing follows yet, and the photo needs a look.
    expect(await followFaces(db, "mem00060")).toEqual([]);
    expect((await photoStamps(db, ["mem00060"])).get("mem00060")).toBe("look");
    // Someone they don't know: it counts for nothing now.
    await db.update(faces).set({ ignored: true }).where(eq(faces.id, "face0602"));
    expect(await followFaces(db, "mem00060")).toEqual(["personpaul"]);
    expect((await photoStamps(db, ["mem00060"])).get("mem00060")).toBe("confirmed");
  });
});

describe("taking someone out of a photo by hand", () => {
  it("takes their name off its faces too, which the site won't name for them again", async () => {
    const { leftPhoto } = await import("@/lib/face-fix");
    const { facesNot, peopleKeptIn } = await import("@/lib/db/schema");
    await db.insert(memories).values(photo("mem00030"));
    await db.insert(memoryPeople).values({ memoryId: "mem00030", personId: "personanna" });
    await db.insert(peopleKeptIn).values({ memoryId: "mem00030", personId: "personanna" });
    await db.insert(faces).values(face("face0301", "mem00030", near(0, 96), "personanna"));
    // The edit already took Anna out of "Who's in the photo"; her name leaves the face too.
    await db.delete(memoryPeople).where(eq(memoryPeople.memoryId, "mem00030"));
    await leftPhoto(db, "mem00030", ["personanna"]);
    expect((await db.select().from(faces).where(eq(faces.id, "face0301")))[0]).toMatchObject({ personId: null, auto: false });
    expect((await db.select().from(facesNot).where(eq(facesNot.faceId, "face0301"))).map((row) => row.personId)).toEqual(["personanna"]);
    expect((await db.select().from(peopleNotIn).where(eq(peopleNotIn.memoryId, "mem00030"))).map((row) => row.personId)).toEqual(["personanna"]);
    expect(await db.select().from(peopleKeptIn).where(eq(peopleKeptIn.memoryId, "mem00030"))).toEqual([]);
  });
});

describe("the photos to ask about", () => {
  it("lists photos with an unnamed face and names without a face there, for everyone or for whoever added them", async () => {
    const { photosToAsk } = await import("@/lib/face-fix");
    await db.insert(members).values([
      { id: "member001", name: "Ruth", role: "owner" },
      { id: "member002", name: "Lena", role: "member" },
    ]);
    await db.insert(memories).values([{ ...photo("mem00020"), authorId: "member002" }, { ...photo("mem00021"), authorId: "member001" }]);
    await db.insert(memoryPeople).values([
      { memoryId: "mem00020", personId: "personpaul" },
      { memoryId: "mem00021", personId: "personanna" },
    ]);
    // Photo 20: an unnamed face, Paul named on the photo without a face. Photo 21: Anna's face named, nothing to ask.
    await db.insert(faces).values([face("face0201", "mem00020", near(5, 94)), face("face0211", "mem00021", near(0, 95), "personanna")]);
    const all = await photosToAsk(db, null);
    expect(all.find((one) => one.memoryId === "mem00020")).toMatchObject({ options: ["personpaul"], faces: [{ id: "face0201", personId: null }] });
    expect(all.some((one) => one.memoryId === "mem00021")).toBe(false);
    expect((await photosToAsk(db, "member002")).map((one) => one.memoryId)).toEqual(["mem00020"]);
    expect(await photosToAsk(db, "member001")).toEqual([]);
  });

  it("asks once about names without a face the pass couldn't settle, unless someone kept them", async () => {
    const { keptOnPhoto, photosToAsk } = await import("@/lib/face-fix");
    // Photo 12: the site named Anna by itself beside an unclear face; Paul is on it without a face.
    expect((await photosToAsk(db, null)).find((one) => one.memoryId === "mem00012")).toMatchObject({
      extras: ["personpaul"],
      faces: [{ id: "face0121", personId: "personanna", auto: true }],
    });
    // Photo 20 still asks about its face; Paul is a choice there and, not kept, a name without a face.
    expect((await photosToAsk(db, null)).find((one) => one.memoryId === "mem00020")).toMatchObject({ options: ["personpaul"], extras: ["personpaul"] });
    await keptOnPhoto(db, "mem00012", ["personpaul"]);
    await keptOnPhoto(db, "mem00020", ["personpaul"]);
    const after = await photosToAsk(db, null);
    expect(after.some((one) => one.memoryId === "mem00012")).toBe(false);
    expect(after.find((one) => one.memoryId === "mem00020")).toMatchObject({ options: ["personpaul"], extras: [] });
  });
});

describe("the photos the site marked", () => {
  it("lists those with a name the site gave by itself that nobody checked, for everyone or for one person", async () => {
    const { photosToConfirm } = await import("@/lib/face-fix");
    await db.insert(memories).values([photo("mem00070"), photo("mem00071")]);
    await db.insert(memoryPeople).values([
      { memoryId: "mem00070", personId: "personanna" },
      { memoryId: "mem00071", personId: "personanna" },
    ]);
    await db.insert(faces).values([
      { ...face("face0701", "mem00070", near(6, 30), "personanna"), auto: true },
      face("face0711", "mem00071", near(6, 31), "personanna"),
    ]);
    const all = await photosToConfirm(db);
    expect(all.photos.find((one) => one.memoryId === "mem00070")).toMatchObject({ autoIds: ["personanna"], thumb: "m/mem00070/thumb.jpg" });
    // Named by hand: nothing to confirm there.
    expect(all.photos.some((one) => one.memoryId === "mem00071")).toBe(false);
    expect((await photosToConfirm(db, "personanna")).photos.map((one) => one.memoryId)).toContain("mem00070");
    expect((await photosToConfirm(db, "personpaul")).photos.map((one) => one.memoryId)).not.toContain("mem00070");
  });

  it("leaves the bits of a face out of the questions", async () => {
    const { photosToAsk } = await import("@/lib/face-fix");
    await db.insert(memories).values(photo("mem00073"));
    await db.insert(memoryPeople).values([
      { memoryId: "mem00073", personId: "personanna" },
      { memoryId: "mem00073", personId: "personpaul" },
    ]);
    await db.insert(faces).values([
      { ...face("face0731", "mem00073", near(6, 32), "personanna"), box: { x: 0.3, y: 0.3, w: 0.4, h: 0.4 } },
      // A chin the finder took for a face of its own, inside Anna's.
      { ...face("face0732", "mem00073", near(7, 33)), box: { x: 0.45, y: 0.6, w: 0.08, h: 0.08 } },
    ]);
    const asked = (await photosToAsk(db, null)).find((one) => one.memoryId === "mem00073");
    // Still asked about (Paul is named without a face), but only Anna's face is there.
    expect(asked?.faces.map((one) => one.id)).toEqual(["face0731"]);
    expect(asked?.extras).toEqual(["personpaul"]);
  });
});

describe("an animal the site took off before its card said so", () => {
  it("comes back to the photos the site took it off, never those a member did", async () => {
    const { animalsBack } = await import("@/lib/face-fix");
    await db.insert(people).values({ id: "personlena", name: "Lena" });
    await db.insert(memories).values([photo("mem00080"), photo("mem00081")]);
    await db.insert(peopleNotIn).values([
      { memoryId: "mem00080", personId: "personlena", bySite: true },
      { memoryId: "mem00081", personId: "personlena", bySite: false },
    ]);
    // Not known as an animal yet: nothing comes back.
    expect(await animalsBack(db)).toBe(0);
    await db.update(people).set({ relation: "הכלבה של המשפחה" }).where(eq(people.id, "personlena"));
    expect(await animalsBack(db, "personlena")).toBe(1);
    expect((await db.select().from(memoryPeople).where(eq(memoryPeople.personId, "personlena"))).map((row) => row.memoryId)).toEqual(["mem00080"]);
    expect((await db.select().from(peopleNotIn).where(eq(peopleNotIn.personId, "personlena"))).map((row) => row.memoryId)).toEqual(["mem00081"]);
  });
});
