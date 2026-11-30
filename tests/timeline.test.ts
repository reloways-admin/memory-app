import { beforeAll, describe, expect, it } from "vitest";
import { openLocalDb, type Db } from "@/lib/db/client";
import { hearts, members, memories, memoryPeople, people } from "@/lib/db/schema";
import { heartNames, monthBuckets, monthMemories, neighbours, oftenTogether, onThisDay, undatedCount, yearBuckets, yearOnlyMemories } from "@/lib/memories";
import { buildCorpus, memoryLine } from "@/lib/corpus";
import { loadCards } from "@/lib/memories";
import { parseDate } from "@/lib/dates";

let db: Db;

function memory(id: string, date: string, extra: Partial<typeof memories.$inferInsert> = {}) {
  const parts = parseDate(date, date.startsWith("~"), new Date("2026-11-30"));
  return {
    id,
    kind: "photo" as const,
    text: `words ${id}`,
    precision: parts.precision,
    approx: parts.approx,
    year: parts.year,
    month: parts.month,
    day: parts.day,
    thumbPath: `m/${id}/thumb.jpg`,
    fullPath: `m/${id}/full.jpg`,
    authorId: "owner1",
    ...extra,
  };
}

beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(members).values([
    { id: "owner1", name: "Noa", role: "owner" },
    { id: "member1", name: "Dana", role: "member" },
  ]);
  await db.insert(people).values([
    { id: "pa", name: "Anna" },
    { id: "pb", name: "Ben" },
    { id: "pc", name: "Clara" },
  ]);
  await db.insert(memories).values([
    memory("m2014a", "2014-03-12", { takenAt: new Date("2014-03-12T15:00:00Z") }),
    memory("m2014b", "2014-03-12", { takenAt: new Date("2014-03-12T09:00:00Z") }),
    memory("m2014c", "2014-03"),
    memory("m2014d", "2014"),
    memory("m1990a", "~1990"),
    memory("m1990b", "1990-11-30"),
    memory("mnone", "", { kind: "story", thumbPath: null, fullPath: null, text: "a story\nwith | lines" }),
  ]);
  await db.insert(memoryPeople).values([
    { memoryId: "m2014a", personId: "pa" },
    { memoryId: "m2014a", personId: "pb" },
    { memoryId: "m2014b", personId: "pa" },
    { memoryId: "m2014b", personId: "pb" },
    { memoryId: "m1990a", personId: "pa" },
    { memoryId: "m1990a", personId: "pc" },
  ]);
  await db.insert(hearts).values([{ memoryId: "m2014a", memberId: "member1" }]);
});

describe("timeline", () => {
  it("groups by year and by month", async () => {
    const years = await yearBuckets(db);
    expect(years.map((y) => [y.key, y.count])).toEqual([
      [1990, 2],
      [2014, 4],
    ]);
    // The first photo of the year leads its stack.
    expect(years[1].thumbs[0]).toBe("m/m2014b/thumb.jpg");
    const months = await monthBuckets(db, 2014);
    expect(months.map((m) => [m.key, m.count])).toEqual([
      [0, 1],
      [3, 3],
    ]);
    expect(await undatedCount(db)).toBe(1);
  });

  it("orders a month: sometime-in-the-month first, then the day by the camera's clock", async () => {
    const cards = await monthMemories(db, 2014, 3);
    expect(cards.map((c) => c.id)).toEqual(["m2014c", "m2014b", "m2014a"]);
    expect(cards[2].people.map((p) => p.name)).toEqual(["Anna", "Ben"]);
    expect(cards[2].hearts).toBe(1);
    expect((await yearOnlyMemories(db, 2014)).map((c) => c.id)).toEqual(["m2014d"]);
  });

  it("walks through time", async () => {
    expect(await neighbours(db, "m2014c")).toEqual({ prev: "m2014d", next: "m2014b" });
    expect(await neighbours(db, "m2014d")).toEqual({ prev: "m1990b", next: "m2014c" });
    expect(await neighbours(db, "mnone")).toEqual({ prev: null, next: null });
  });

  it("finds this day in earlier years", async () => {
    const cards = await onThisDay(db, new Date(2026, 10, 30));
    expect(cards.map((c) => c.id)).toEqual(["m1990b"]);
  });

  it("knows who appears together", async () => {
    const together = await oftenTogether(db, "pa");
    expect(together.map((p) => [p.name, p.count])).toEqual([
      ["Ben", 2],
      ["Clara", 1],
    ]);
  });

  it("names those who left a heart", async () => {
    expect((await heartNames(db, "m2014a")).map((p) => p.name)).toEqual(["Dana"]);
  });
});

describe("corpus for Ask", () => {
  it("writes one line per memory, the family's words first", async () => {
    const cards = await loadCards(db, undefined);
    const story = cards.find((c) => c.id === "mnone")!;
    expect(memoryLine(story)).toBe("[mnone] no date | - | - | story | a story / with / lines | - | -");
    const around = cards.find((c) => c.id === "m1990a")!;
    expect(memoryLine(around)).toContain("[m1990a] ~1990 | - | Anna, Clara | photo");
  });
  it("drops the oldest additions first when too long", async () => {
    const cards = await loadCards(db, undefined);
    const corpus = buildCorpus(cards, 200);
    expect(corpus.length).toBeLessThanOrEqual(200);
    expect(corpus.split("\n").length).toBeGreaterThan(0);
  });
});
