import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { faces, facesNot, inbox, members, memories, memoryPeople, people, peopleMerged, peopleNotIn, settings } from "@/lib/db/schema";
import { likelySame, mergedInto, mergePeople } from "@/lib/people-merge";

let db: Db;

const memory = (id: string) => ({ id, kind: "photo" as const, text: "", precision: "none" as const, approx: false, fullPath: `m/${id}/full.jpg`, thumbPath: `m/${id}/thumb.jpg` });
const face = (id: string, memoryId: string, personId: string | null) => ({ id, memoryId, box: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, pattern: null, score: 0.9, personId });

beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(members).values([
    { id: "member001", name: "Ruth", role: "owner" },
    { id: "member002", name: "Anna", role: "member" },
  ]);
  await db.insert(people).values([
    { id: "personkeep", name: "Anna", names: { de: "Anna" } },
    { id: "persongone", name: "Anna K", names: { he: "אנה", de: "Anna K" }, relation: "Schwester" },
    { id: "personlena", name: "Lena" },
  ]);
  await db.insert(settings).values({ id: 1, name: "Karl", subjectPersonId: "persongone" });
  await db.update(members).set({ personId: "persongone" }).where(eq(members.id, "member002"));
  await db.insert(memories).values(["mem00001", "mem00002", "mem00003", "mem00004"].map(memory));
  await db.insert(memoryPeople).values([
    { memoryId: "mem00001", personId: "personkeep" },
    { memoryId: "mem00001", personId: "persongone" },
    { memoryId: "mem00002", personId: "persongone" },
    { memoryId: "mem00003", personId: "personkeep" },
  ]);
  await db.insert(peopleNotIn).values([
    { memoryId: "mem00003", personId: "persongone" },
    { memoryId: "mem00004", personId: "persongone" },
  ]);
  await db.insert(faces).values([face("face0001", "mem00001", "persongone"), face("face0002", "mem00003", "personkeep"), face("face0003", "mem00002", null)]);
  await db.insert(facesNot).values([
    { faceId: "face0002", personId: "persongone" },
    { faceId: "face0003", personId: "persongone" },
  ]);
  await db.insert(inbox).values({ id: "wait0001", ownerId: "member001", source: "upload", fullPath: "m/wait0001/full.jpg", thumbPath: "m/wait0001/thumb.jpg", width: 100, height: 100, bytes: 1, personIds: ["persongone", "personlena"] });
});

describe("making two cards of one person one", () => {
  it("finds the cards that may be the same person by the first name", async () => {
    expect(await likelySame(db, "personkeep")).toEqual(["persongone"]);
  });

  it("moves everything to the card that stays, keeps the other as it was, and leads its old link there", async () => {
    expect(await mergePeople(db, "personkeep", "persongone", "member001")).toEqual({ ok: true });
    const who = await db.select().from(memoryPeople).where(eq(memoryPeople.personId, "personkeep"));
    expect(who.map((row) => row.memoryId).sort()).toEqual(["mem00001", "mem00002", "mem00003"]);
    // "Not in" moved, except where "Who's in it" now says they are.
    expect((await db.select().from(peopleNotIn)).map((row) => `${row.memoryId}:${row.personId}`)).toEqual(["mem00004:personkeep"]);
    expect((await db.select().from(faces).where(eq(faces.personId, "personkeep"))).map((row) => row.id).sort()).toEqual(["face0001", "face0002"]);
    expect((await db.select().from(facesNot)).map((row) => `${row.faceId}:${row.personId}`)).toEqual(["face0003:personkeep"]);
    expect((await db.select().from(members).where(eq(members.id, "member002")))[0].personId).toBe("personkeep");
    expect((await db.select().from(settings))[0].subjectPersonId).toBe("personkeep");
    expect((await db.select().from(inbox))[0].personIds).toEqual(["personkeep", "personlena"]);
    const kept = (await db.select().from(people).where(eq(people.id, "personkeep")))[0];
    expect(kept.names).toEqual({ he: "אנה", de: "Anna" });
    expect(kept.relation).toBe("Schwester");
    expect(await db.select().from(people).where(eq(people.id, "persongone"))).toEqual([]);
    expect((await db.select().from(peopleMerged))[0]).toMatchObject({ id: "persongone", intoId: "personkeep", name: "Anna K", relation: "Schwester", mergedBy: "member001" });
    expect(await mergedInto(db, "persongone")).toBe("personkeep");
  });

  it("never makes one of two cards that each belong to a member, or of a card with itself", async () => {
    await db.insert(people).values({ id: "personlenb", name: "Lena B" });
    await db.insert(members).values({ id: "member003", name: "Lena", personId: "personlena" });
    await db.insert(members).values({ id: "member004", name: "Lena B", personId: "personlenb" });
    expect(await mergePeople(db, "personlena", "personlenb", null)).toEqual({ ok: false, reason: "two-members" });
    expect(await mergePeople(db, "personlena", "personlena", null)).toEqual({ ok: false, reason: "same" });
    expect(await mergePeople(db, "personlena", "nobody00", null)).toEqual({ ok: false, reason: "missing" });
  });

  it("keeps someone who asked not to be found so, and their faces go", async () => {
    await db.insert(people).values({ id: "personhide", name: "Anna H", faceOptOut: true });
    await mergePeople(db, "personkeep", "personhide", null);
    expect((await db.select().from(people).where(eq(people.id, "personkeep")))[0].faceOptOut).toBe(true);
    expect(await db.select().from(faces).where(eq(faces.personId, "personkeep"))).toEqual([]);
    // "Who's in it" stays, since people said so.
    expect((await db.select().from(memoryPeople).where(eq(memoryPeople.personId, "personkeep"))).length).toBe(3);
  });
});
