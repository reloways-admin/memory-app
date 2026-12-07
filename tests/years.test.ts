import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { members, memories, yearAnswers } from "@/lib/db/schema";
import {
  askCounts,
  askedAbout,
  askFor,
  cancelAsk,
  chooseAnswer,
  createAsks,
  onCameraDay,
  openAskOf,
  overview,
  saveAnswer,
  sendAnswers,
  shownYearOf,
  undoAnswer,
  validYear,
} from "@/lib/years";

let db: Db;
const ADMIN = "memadmin01";
const KARL = "memkarl001";
const DANIEL = "memdani001";
const GONE = "memgone001";
const camera = new Date("2026-12-07T10:00:00Z");
const photo = (id: string, more: Partial<typeof memories.$inferInsert> = {}): typeof memories.$inferInsert => ({
  id,
  kind: "photo",
  thumbPath: `m/${id}/thumb.jpg`,
  fullPath: `m/${id}/full.jpg`,
  reprint: true,
  ...more,
});
const year = async (id: string) => (await db.select().from(memories).where(eq(memories.id, id)))[0];
let karlAsk = "";
let danielAsk = "";

beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(members).values([
    { id: ADMIN, name: "Lena", role: "owner" },
    { id: KARL, name: "Karl", role: "member" },
    { id: DANIEL, name: "Daniel", role: "member" },
    { id: GONE, name: "Anna", role: "member", revokedAt: new Date("2026-01-01T00:00:00Z") },
  ]);
  await db.insert(memories).values([
    // On the day it was photographed again, with the AI's year for the picture inside.
    photo("memo00001", { precision: "day", year: 2026, month: 12, day: 7, takenAt: camera, insideYear: 1968, createdAt: new Date("2026-12-07T10:01:00Z") }),
    // Already moved to a year.
    photo("memo00002", { precision: "year", approx: true, year: 1975, createdAt: new Date("2026-12-07T10:02:00Z") }),
    // On its camera day, and the AI couldn't tell.
    photo("memo00003", { precision: "day", year: 2026, month: 12, day: 7, takenAt: camera, createdAt: new Date("2026-12-07T10:03:00Z") }),
    // Never asked about: hidden, personal, kept for a few, or not a photo of a photo.
    photo("memo00004", { precision: "year", year: 1980, hiddenAt: camera }),
    photo("memo00005", { precision: "year", year: 1981, calm: "personal" }),
    photo("memo00006", { precision: "year", year: 1982, reprint: false }),
    photo("memo00007", { precision: "year", year: 1983, onlyFor: [KARL], hiddenAt: camera }),
  ]);
});

describe("which year a photo of a photo shows", () => {
  it("is the AI's year while it is on its camera day, else its own", async () => {
    expect(onCameraDay(await year("memo00001"))).toBe(true);
    expect(shownYearOf(await year("memo00001"))).toBe(1968);
    expect(onCameraDay(await year("memo00002"))).toBe(false);
    expect(shownYearOf(await year("memo00002"))).toBe(1975);
    expect(shownYearOf(await year("memo00003"))).toBeNull();
  });

  it("takes only whole years up to now", () => {
    expect(validYear(1968)).toBe(true);
    expect(validYear(1849)).toBe(false);
    expect(validYear(3000)).toBe(false);
    expect(validYear(1968.5)).toBe(false);
  });
});

describe("asking the family", () => {
  it("counts only photos of photos the whole family sees", async () => {
    expect(await askCounts(db)).toEqual({ all: 3, open: 2 });
  });

  it("asks each person once, never someone blocked", async () => {
    const asks = await createAsks(db, ADMIN, [KARL, DANIEL, GONE], "all");
    expect(asks.map((ask) => [ask.memberId, ask.count])).toEqual([
      [KARL, 3],
      [DANIEL, 3],
    ]);
    karlAsk = asks[0].askId;
    danielAsk = asks[1].askId;
    const again = await createAsks(db, ADMIN, [KARL], "all");
    expect(again).toEqual([{ memberId: KARL, askId: karlAsk, count: 3 }]);
    const mine = await askFor(db, KARL);
    expect(mine?.items.map((item) => [item.memoryId, item.shownYear, item.shownFromAi])).toEqual([
      ["memo00001", 1968, true],
      ["memo00002", 1975, false],
      ["memo00003", null, false],
    ]);
    expect((await openAskOf(db, KARL))?.count).toBe(3);
  });

  it("keeps answers as a draft: only the asked person's, and nothing changes yet", async () => {
    expect(await saveAnswer(db, DANIEL, karlAsk, "memo00002", "changed", 1972)).toBe(false);
    expect(await saveAnswer(db, KARL, karlAsk, "memo00002", "changed", 1849)).toBe(false);
    expect(await saveAnswer(db, KARL, karlAsk, "memo00002", "changed", 1972)).toBe(true);
    expect((await year("memo00002")).year).toBe(1975);
  });

  it("lets the photos open for the person asked", async () => {
    expect(await askedAbout(db, KARL, ["memo00001"])).toBe(true);
    expect(await askedAbout(db, KARL, ["memo00006"])).toBe(false);
    expect(await askedAbout(db, GONE, ["memo00001"])).toBe(false);
  });
});

describe("sending", () => {
  it("puts the years in at once, given by whoever sent them", async () => {
    expect(await sendAnswers(db, KARL, karlAsk)).toEqual({ same: 1, changed: 1, unknown: 1 });
    const first = await year("memo00001");
    expect([first.precision, first.year, first.approx, first.takenAt, first.insideYear, first.yearBy]).toEqual(["year", 1968, true, null, null, KARL]);
    const second = await year("memo00002");
    expect([second.year, second.yearBy]).toEqual([1972, KARL]);
    // "Don't know" changes nothing.
    expect((await year("memo00003")).precision).toBe("day");
    expect(await sendAnswers(db, KARL, karlAsk)).toBeNull();
    expect(await saveAnswer(db, KARL, karlAsk, "memo00001", "changed", 1960)).toBe(false);
    expect(await openAskOf(db, KARL)).toBeNull();
  });

  it("lets an admin choose when two people give different years", async () => {
    await saveAnswer(db, DANIEL, danielAsk, "memo00001", "changed", 1970);
    await saveAnswer(db, DANIEL, danielAsk, "memo00003", "changed", 1980);
    expect(await sendAnswers(db, DANIEL, danielAsk)).toEqual({ same: 1, changed: 2, unknown: 0 });
    // Karl already gave 1968 and 1972: Daniel's 1970 and 1975 wait; 1980 goes in.
    expect((await year("memo00001")).year).toBe(1968);
    expect((await year("memo00002")).year).toBe(1972);
    expect([(await year("memo00003")).year, (await year("memo00003")).yearBy]).toEqual([1980, DANIEL]);

    const seen = await overview(db);
    expect(seen.counts).toEqual({ same: 2, changed: 3, unknown: 1 });
    expect(seen.conflicts.map((conflict) => [conflict.memoryId, conflict.now, conflict.options.map((option) => option.year).sort()])).toEqual([
      ["memo00001", 1968, [1968, 1970]],
      ["memo00002", 1972, [1972, 1975]],
    ]);
    expect(seen.moves.map((move) => [move.memoryId, move.from, move.to, move.changed, move.by])).toEqual([
      ["memo00001", null, 1968, false, "Karl"],
      ["memo00002", 1975, 1972, true, "Karl"],
      ["memo00003", null, 1980, true, "Daniel"],
    ]);

    expect(await chooseAnswer(db, danielAsk, "memo00001")).toBe(true);
    expect([(await year("memo00001")).year, (await year("memo00001")).yearBy]).toEqual([1970, DANIEL]);
    const outcomes = await db.select({ askId: yearAnswers.askId, outcome: yearAnswers.outcome }).from(yearAnswers).where(eq(yearAnswers.memoryId, "memo00001"));
    expect(Object.fromEntries(outcomes.map((row) => [row.askId === karlAsk ? "karl" : "daniel", row.outcome]))).toEqual({ karl: "lost", daniel: "applied" });
  });

  it("lets an admin take a year back, only while it still stands", async () => {
    expect(await undoAnswer(db, karlAsk, "memo00002")).toBe(true);
    const back = await year("memo00002");
    expect([back.precision, back.year, back.approx, back.yearBy]).toEqual(["year", 1975, true, null]);
    expect(await undoAnswer(db, karlAsk, "memo00002")).toBe(false);
    // Karl's 1968 was set aside when Daniel's was chosen.
    expect(await undoAnswer(db, karlAsk, "memo00001")).toBe(false);
    // Daniel's 1970 goes back to Karl's 1968, which was there before it.
    expect(await undoAnswer(db, danielAsk, "memo00001")).toBe(true);
    expect([(await year("memo00001")).year, (await year("memo00001")).yearBy]).toEqual([1968, KARL]);
  });

  it("takes back only a question nobody sent", async () => {
    expect(await cancelAsk(db, karlAsk)).toBe(false);
    // Every photo has a year now: asking about those without one asks nothing.
    expect(await createAsks(db, ADMIN, [KARL], "open")).toEqual([]);
    const [fresh] = await createAsks(db, ADMIN, [KARL], "all");
    expect([fresh.count, fresh.askId === karlAsk]).toEqual([3, false]);
    expect(await cancelAsk(db, fresh.askId)).toBe(true);
    expect(await openAskOf(db, KARL)).toBeNull();
  });
});
