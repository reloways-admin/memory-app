import { beforeAll, describe, expect, it } from "vitest";
import { openLocalDb, type Db } from "@/lib/db/client";
import { comments, hearts, inbox, members, memories, notes, sessions } from "@/lib/db/schema";
import { activityFor, inBatches, unseenActivity, yearsOf } from "@/lib/activity";

/**
 * "Updates" for admins (app/activity, lib/activity.ts): what others did, and what this admin did, from
 * what the site already keeps; batches of memories added together; the number on the bell.
 */
const at = (minute: number) => new Date(Date.UTC(2026, 11, 7, 10, minute));

describe("batches", () => {
  it("are runs with no gap longer than the limit", () => {
    const rows = [at(0), at(5), at(14), at(40), at(41)].map((date) => ({ at: date }));
    expect(inBatches(rows, 15 * 60_000).map((batch) => batch.length)).toEqual([3, 2]);
    expect(inBatches([])).toEqual([]);
  });

  it("know the years they are from", () => {
    expect(yearsOf([{ year: 1994 }, { year: null }, { year: 1987 }])).toEqual({ from: 1987, to: 1994 });
    expect(yearsOf([{ year: null }])).toBeNull();
  });
});

describe("what happened", () => {
  let db: Db;
  const ADMIN = "actadmin01";
  const KARL = "actmember1";
  const now = new Date(Date.UTC(2026, 11, 7, 12, 0));
  beforeAll(async () => {
    db = await openLocalDb();
    await db.insert(members).values([
      { id: ADMIN, name: "Lena", role: "owner" },
      { id: KARL, name: "Karl", role: "member", invitedBy: "Lena", createdAt: at(1) },
    ]);
    await db.insert(memories).values([
      { id: "actmem0001", kind: "photo", thumbPath: "m/actmem0001/thumb.jpg", authorId: KARL, year: 1990, createdAt: at(2) },
      { id: "actmem0002", kind: "photo", thumbPath: "m/actmem0002/thumb.jpg", authorId: KARL, year: 1994, createdAt: at(3) },
      { id: "actmem0003", kind: "photo", thumbPath: "m/actmem0003/thumb.jpg", authorId: ADMIN, year: 2016, createdAt: at(10) },
      { id: "actmem0004", kind: "photo", thumbPath: "m/actmem0004/thumb.jpg", authorId: ADMIN, year: 2026, createdAt: at(12) },
    ]);
    await db.insert(comments).values({ id: "actcomm001", memoryId: "actmem0003", memberId: KARL, text: "So schön", createdAt: at(20) });
    await db.insert(hearts).values({ memoryId: "actmem0003", memberId: KARL, createdAt: at(21) });
    await db.insert(notes).values({ id: "actnote001", memberId: KARL, text: "Liebe Ruth", createdAt: at(22) });
    await db.insert(sessions).values({ id: "actsession1", memberId: KARL, createdAt: at(1) });
    await db.insert(inbox).values({ id: "actinbox01", ownerId: ADMIN, source: "upload", kind: "photo", fullPath: "m/actinbox01/full.jpg", thumbPath: "m/actinbox01/thumb.jpg", width: 800, height: 600, bytes: 1000, createdAt: at(30) } as typeof inbox.$inferInsert);
  });

  it("lists what others did, newest first, and what the admin did", async () => {
    const { news, mine } = await activityFor(db, { id: ADMIN, name: "Lena" }, true, now);
    expect(news.map((entry) => entry.kind)).toEqual(["note", "heart", "comment", "added", "firstVisit"]);
    const added = news.find((entry) => entry.kind === "added")!;
    expect([added.count, added.years, added.who?.name]).toEqual([2, { from: 1990, to: 1994 }, "Karl"]);
    expect(added.href).toContain("/activity/added?by=actmember1");
    expect(mine.map((entry) => entry.kind)).toEqual(["uploaded", "approved", "invited"]);
    const approved = mine.find((entry) => entry.kind === "approved")!;
    expect([approved.count, approved.where, approved.years]).toEqual([2, "personal", { from: 2016, to: 2026 }]);
    expect(mine.find((entry) => entry.kind === "invited")?.joined).toBe(false);
  });

  it("counts what others did since the admin last looked", async () => {
    expect(await unseenActivity(db, { id: ADMIN }, at(0), now)).toBe(5);
    expect(await unseenActivity(db, { id: ADMIN }, at(21), now)).toBe(1);
  });
});
