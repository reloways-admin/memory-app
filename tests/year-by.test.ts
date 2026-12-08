import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { members, memories } from "@/lib/db/schema";
import { createAsks, overview, saveAnswer, sendAnswers } from "@/lib/years";
import { changedLater, dateMoved, photoName, yearByShown } from "@/lib/year-by";

/**
 * «The year from …» (memories.yearBy) belongs to a family member's answer only while it is still their
 * year: a date put by hand afterwards is that person's (lib/year-by.ts), and the family's answers page
 * says what the photo has now.
 */
const about = (year: number) => ({ precision: "year", approx: true, year, month: null, day: null });

describe("whose date it is", () => {
  it("a date put by hand that differs moves it; the same date doesn't", () => {
    expect(dateMoved(about(1995), about(1995))).toBe(false);
    expect(dateMoved(about(1995), about(1996))).toBe(true);
    expect(dateMoved(about(1995), { precision: "day", approx: false, year: 1995, month: 7, day: 1 })).toBe(true);
    expect(dateMoved(about(1995), { ...about(1995), approx: false })).toBe(true);
  });

  it("the name shows only with a year as an answer puts it", () => {
    expect(yearByShown({ precision: "year" })).toBe(true);
    expect(yearByShown({ precision: "day" })).toBe(false);
    expect(yearByShown({ precision: "month" })).toBe(false);
  });

  it("the answers page tells what the photo has now, when it changed afterwards", () => {
    expect(changedLater(2025, about(2025))).toBeNull();
    expect(changedLater(2025, { precision: "day", approx: false, year: 2026, month: 11, day: 27 })).toEqual({ precision: "day", approx: false, year: 2026, month: 11, day: 27 });
    expect(changedLater(2025, about(2024))).toEqual(about(2024));
  });
});

describe("what a photo is called in a list", () => {
  it("its title, else the first line of its words, cut to a line", () => {
    expect(photoName({ title: " Am Fenster ", text: "Andere Worte" })).toBe("Am Fenster");
    expect(photoName({ title: null, text: "\n  Am Fenster\nzweite Zeile" })).toBe("Am Fenster");
    expect(photoName({ title: "", text: "" })).toBeNull();
    const long = photoName({ title: null, text: "Wort ".repeat(40) })!;
    expect(long.length).toBeLessThanOrEqual(80);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("on the family's answers page", () => {
  let db: Db;
  const ADMIN = "ybadmin001";
  const RUTH = "ybruth0001";
  beforeAll(async () => {
    db = await openLocalDb();
    await db.insert(members).values([
      { id: ADMIN, name: "Lena", role: "owner" },
      { id: RUTH, name: "Ruth", role: "member" },
    ]);
    const old = (id: string, minute: number) => ({
      id,
      kind: "photo" as const,
      thumbPath: `m/${id}/thumb.jpg`,
      reprint: true,
      precision: "year" as const,
      approx: true,
      year: 2025,
      createdAt: new Date(Date.UTC(2026, 11, 7, 10, minute)),
    });
    await db.insert(memories).values([old("ybmemo0001", 1), { ...old("ybmemo0002", 2), text: "Erinnerungen am Fenster\nund mehr" }]);
  });

  it("a photo dated by hand after the answer shows its date now, and no way to take the answer back", async () => {
    const [ask] = await createAsks(db, ADMIN, [RUTH], "all");
    expect(await saveAnswer(db, RUTH, ask.askId, "ybmemo0001", "changed", 1994)).toBe(true);
    expect(await saveAnswer(db, RUTH, ask.askId, "ybmemo0002", "changed", 1996)).toBe(true);
    await sendAnswers(db, RUTH, ask.askId);
    // Afterwards someone puts the day it was taken on the first.
    await db.update(memories).set({ title: "Am Fenster", precision: "day", approx: false, year: 2026, month: 11, day: 27, yearBy: null }).where(eq(memories.id, "ybmemo0001"));
    const { moves } = await overview(db);
    const byId = Object.fromEntries(moves.map((move) => [move.memoryId, move]));
    expect(byId.ybmemo0001.later).toEqual({ precision: "day", approx: false, year: 2026, month: 11, day: 27 });
    expect(byId.ybmemo0002.later).toBeNull();
    expect(byId.ybmemo0002.to).toBe(1996);
    // The page shows each photo as it is now: its name, if it has one, and its date.
    expect(byId.ybmemo0001.title).toBe("Am Fenster");
    expect(byId.ybmemo0001.date).toEqual({ precision: "day", approx: false, year: 2026, month: 11, day: 27 });
    expect(byId.ybmemo0002.title).toBeNull();
    expect(photoName(byId.ybmemo0002)).toBe("Erinnerungen am Fenster");
    expect(byId.ybmemo0002.date).toMatchObject({ precision: "year", year: 1996 });
  });
});
