import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { members, people } from "@/lib/db/schema";
import { cleanName, renameMemberRow } from "@/lib/member-name";

/** An admin fixes how a member's name is written (app/actions.ts renameMember → lib/member-name.ts). */
describe("a member's name, fixed by an admin", () => {
  let db: Db;
  beforeAll(async () => {
    db = await openLocalDb();
    await db.insert(people).values([
      { id: "namecard01", name: "Mimi", names: { he: "מימי", de: "Mimi", en: "Mimi" } },
      { id: "namecard02", name: "Mama", names: { he: "אמא", de: "Mama", en: "Mum" } },
    ]);
    await db.insert(members).values([
      { id: "namemem001", name: "Mimi", names: { he: "מימי", de: "Mimi", en: "Mimi" }, role: "member", personId: "namecard01" },
      { id: "namemem002", name: "Anna", role: "member", personId: "namecard02" },
    ]);
  });

  it("tidies what was typed", () => {
    expect(cleanName("  Miriam   Adler ")).toBe("Miriam Adler");
    expect(cleanName("   ")).toBeNull();
    expect(cleanName("x".repeat(100))).toHaveLength(80);
  });

  it("writes the new name, to be written again in each language, and the card with the same name follows", async () => {
    expect(await renameMemberRow(db, "namemem001", "Miriam")).toBe("renamed");
    const [member] = await db.select().from(members).where(eq(members.id, "namemem001"));
    const [card] = await db.select().from(people).where(eq(people.id, "namecard01"));
    expect(member.name).toBe("Miriam");
    expect(member.names).toEqual({});
    expect(card.name).toBe("Miriam");
    expect(card.names).toEqual({});
  });

  it("leaves a card the family named otherwise", async () => {
    expect(await renameMemberRow(db, "namemem002", "Anna Lena")).toBe("renamed");
    const [card] = await db.select().from(people).where(eq(people.id, "namecard02"));
    expect(card.name).toBe("Mama");
    expect(card.names).toEqual({ he: "אמא", de: "Mama", en: "Mum" });
  });

  it("does nothing for the same name or someone who isn't there", async () => {
    expect(await renameMemberRow(db, "namemem002", "Anna Lena")).toBe("same");
    expect(await renameMemberRow(db, "nobody0001", "Karl")).toBe("missing");
  });
});
