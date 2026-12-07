import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { members, memories } from "@/lib/db/schema";
import { askCounts, askFor, createAsks, overview, sendAnswers, shownYearOf, withoutYear } from "@/lib/years";

/**
 * An old photo that came without a date (scanned, cropped or cleaned up): it went in on the AI's year,
 * kept as insideYear too (lib/import/sorted-date.ts keptInsideYear). Until someone in the family gives
 * its year, it counts as one without a year, and the family is asked with the AI's guess.
 */
let db: Db;
const ADMIN = "memadmin01";
const PARENT = "memparent1";
const row = async (id: string) => (await db.select().from(memories).where(eq(memories.id, id)))[0];

beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(members).values([
    { id: ADMIN, name: "Lena", role: "owner" },
    { id: PARENT, name: "Karl", role: "member" },
  ]);
  await db.insert(memories).values([
    // Came without a date: the AI's 1999 is its year and its guess.
    { id: "oldphoto01", kind: "photo", thumbPath: "m/oldphoto01/thumb.jpg", reprint: true, precision: "year", approx: true, year: 1999, insideYear: 1999 },
    // Someone gave this one 1985 by hand: it has its year.
    { id: "oldphoto02", kind: "photo", thumbPath: "m/oldphoto02/thumb.jpg", reprint: true, precision: "year", approx: true, year: 1985, insideYear: 1999 },
  ]);
});

describe("an old photo on the AI's year", () => {
  it("counts as one without a year, with the AI's guess shown", async () => {
    expect(withoutYear(await row("oldphoto01"))).toBe(true);
    expect(shownYearOf(await row("oldphoto01"))).toBe(1999);
    expect(withoutYear(await row("oldphoto02"))).toBe(false);
    expect(await askCounts(db)).toEqual({ all: 2, open: 1 });
  });

  it("is asked about with the AI's year, and a yes makes it the family's", async () => {
    const [ask] = await createAsks(db, ADMIN, [PARENT], "open");
    expect(ask.count).toBe(1);
    const mine = await askFor(db, PARENT);
    expect(mine?.items.map((item) => [item.memoryId, item.shownYear, item.shownFromAi])).toEqual([["oldphoto01", 1999, true]]);
    expect(await sendAnswers(db, PARENT, ask.askId)).toEqual({ same: 1, changed: 0, unknown: 0 });
    const done = await row("oldphoto01");
    expect([done.year, done.insideYear, done.yearBy]).toEqual([1999, null, PARENT]);
    expect(withoutYear(done)).toBe(false);
    expect((await overview(db)).moves.map((move) => [move.from, move.to, move.changed])).toEqual([[null, 1999, false]]);
  });
});
