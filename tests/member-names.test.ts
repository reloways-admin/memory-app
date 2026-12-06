import { beforeAll, describe, expect, it } from "vitest";
import { asc } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { members } from "@/lib/db/schema";
import { localMemberName } from "@/lib/local-names";

let db: Db;

beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(members).values([
    { id: "memmiriam1", name: "מרים", names: { he: "מרים", de: "Miriam", en: "Miriam" }, role: "member" },
    { id: "memlena001", name: "Lena", names: { he: "לנה", de: "Lena", en: "" }, role: "member" },
    { id: "memkarl001", name: "Karl", role: "member" },
  ]);
});

const names = async (lang: "he" | "de" | "en" | null) =>
  (await db.select({ name: localMemberName(lang) }).from(members).orderBy(asc(members.id))).map((row) => row.name);

describe("a member's name in the reader's language", () => {
  it("is written as that language writes it", async () => {
    expect(await names("en")).toEqual(["Karl", "Lena", "Miriam"]);
    expect(await names("he")).toEqual(["Karl", "לנה", "מרים"]);
  });

  it("stays as written when that language has none yet, or outside a page", async () => {
    expect(await names("de")).toEqual(["Karl", "Lena", "Miriam"]);
    expect(await names(null)).toEqual(["Karl", "Lena", "מרים"]);
  });
});
