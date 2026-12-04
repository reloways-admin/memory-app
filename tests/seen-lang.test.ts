import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { members } from "@/lib/db/schema";
import { mailLang, rememberSeenLang } from "@/lib/seen-lang";

describe("the language of a member's emails (lib/seen-lang.ts)", () => {
  let db: Db;
  const seen = async (id: string) => (await db.select({ seenLang: members.seenLang }).from(members).where(eq(members.id, id)))[0].seenLang;

  beforeAll(async () => {
    db = await openLocalDb();
    await db.insert(members).values([
      { id: "seenlang00001", name: "Lena", role: "member" },
      { id: "seenlang00002", name: "Karl", role: "member", lang: "de" },
    ]);
  });

  it("follows what they chose, else what the place showed them, else the place's language", () => {
    expect(mailLang({ lang: "he", seenLang: "en" }, "de")).toBe("he");
    expect(mailLang({ lang: null, seenLang: "en" }, "de")).toBe("en");
    expect(mailLang({ lang: null, seenLang: null }, "de")).toBe("de");
    expect(mailLang({ lang: "xx", seenLang: "yy" }, "de")).toBe("de");
  });

  it("remembers the language shown to someone who never chose one, and follows when it changes", async () => {
    await rememberSeenLang(db, "seenlang00001", "en");
    expect(await seen("seenlang00001")).toBe("en");
    await rememberSeenLang(db, "seenlang00001", "he");
    expect(await seen("seenlang00001")).toBe("he");
  });

  it("leaves someone who chose a language alone", async () => {
    await rememberSeenLang(db, "seenlang00002", "en");
    expect(await seen("seenlang00002")).toBeNull();
  });
});
