import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { members, memories } from "@/lib/db/schema";
import { createAsks, overview, saveAnswer, sendAnswers } from "@/lib/years";

/**
 * A photo the family gave a year goes into the selection by itself (lib/years.ts sendAnswers), unless an
 * admin left it out; "don't know" leaves it as it was.
 */
let db: Db;
const ADMIN = "seladmin01";
const RUTH = "selruth001";
const camera = new Date("2026-12-07T10:00:00Z");
const old = (id: string, more: Partial<typeof memories.$inferInsert> = {}): typeof memories.$inferInsert => ({
  id,
  kind: "photo",
  thumbPath: `m/${id}/thumb.jpg`,
  reprint: true,
  precision: "day",
  year: 2026,
  month: 12,
  day: 7,
  takenAt: camera,
  ...more,
});
const calmOf = async (id: string) => (await db.select({ calm: memories.calm }).from(memories).where(eq(memories.id, id)))[0].calm;

beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(members).values([
    { id: ADMIN, name: "Lena", role: "owner" },
    { id: RUTH, name: "Ruth", role: "member" },
  ]);
  await db.insert(memories).values([
    old("selmemo001", { insideYear: 1968, createdAt: new Date("2026-12-07T10:01:00Z") }),
    old("selmemo002", { insideYear: 1975, calm: "out", createdAt: new Date("2026-12-07T10:02:00Z") }),
    old("selmemo003", { insideYear: 1990, calm: "suggested", createdAt: new Date("2026-12-07T10:03:00Z") }),
    old("selmemo004", { createdAt: new Date("2026-12-07T10:04:00Z") }),
  ]);
});

describe("after the family's answer", () => {
  it("puts the photos with a year into the selection, but not one left out or not known", async () => {
    const [ask] = await createAsks(db, ADMIN, [RUTH], "all");
    expect(ask.count).toBe(4);
    expect(await saveAnswer(db, RUTH, ask.askId, "selmemo002", "changed", 1972)).toBe(true);
    expect(await sendAnswers(db, RUTH, ask.askId)).toEqual({ same: 2, changed: 1, unknown: 1 });
    expect(await calmOf("selmemo001")).toBe("in");
    expect(await calmOf("selmemo002")).toBe("out");
    expect(await calmOf("selmemo003")).toBe("in");
    expect(await calmOf("selmemo004")).toBeNull();
  });

  it("shows each moved photo with where it stands in the selection", async () => {
    const { moves } = await overview(db);
    expect(Object.fromEntries(moves.map((move) => [move.memoryId, move.calm]))).toEqual({ selmemo001: "in", selmemo002: "out", selmemo003: "in" });
  });
});
