import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { members, people } from "@/lib/db/schema";
import { cardForInvitee, isUnclaimed, myCard } from "@/lib/my-card";
import { listPeople } from "@/lib/memories";

let db: Db;

beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(people).values([
    { id: "perlena001", name: "Lena", relation: "Enkelin" },
    { id: "perlenab01", name: "Lena Berg" },
    { id: "perkarl001", name: "Karl" },
  ]);
  await db.insert(members).values([
    { id: "memlena001", name: "Lena Berg", role: "member" },
    { id: "memsam0001", name: "Sam", role: "owner", picture: "https://lh3.googleusercontent.com/a/x" },
  ]);
});

describe("myCard", () => {
  it("offers the cards with my name or first name that nobody has claimed", async () => {
    const card = await myCard(db, "memlena001", "Lena Berg");
    expect(card.asked).toBe(false);
    expect(card.person).toBeNull();
    expect(card.candidates.map((c) => c.id).sort()).toEqual(["perlena001", "perlenab01"]);
  });

  it("a claimed card is mine, and no longer offered to anyone else", async () => {
    await db.update(members).set({ personId: "perlena001" }).where(eq(members.id, "memlena001"));
    const card = await myCard(db, "memlena001", "Lena Berg");
    expect(card.person).toEqual({ id: "perlena001", name: "Lena", relation: "Enkelin" });
    // Linked but never asked (an admin made the card): she still sees the question once.
    expect(card.asked).toBe(false);
    expect(await isUnclaimed(db, "perlena001")).toBe(false);
    expect(await isUnclaimed(db, "perkarl001")).toBe(true);
    expect((await myCard(db, "memsam0001", "Lena")).candidates.map((c) => c.id)).toEqual(["perlenab01"]);
  });

  it("someone with no card here is offered nothing, and asked once", async () => {
    const card = await myCard(db, "memsam0001", "Sam");
    expect(card).toEqual({ asked: false, person: null, candidates: [] });
    await db.update(members).set({ relationAskedAt: new Date() }).where(eq(members.id, "memsam0001"));
    expect((await myCard(db, "memsam0001", "Sam")).asked).toBe(true);
  });

  it("the People page shows a member's own photo on their card", async () => {
    await db.insert(people).values({ id: "persam0001", name: "Sam", relation: "Nachbar" });
    await db.update(members).set({ personId: "persam0001" }).where(eq(members.id, "memsam0001"));
    const sam = (await listPeople(db)).find((person) => person.id === "persam0001");
    expect(sam?.face).toBe("https://lh3.googleusercontent.com/a/x");
    expect((await listPeople(db)).find((person) => person.id === "perkarl001")?.face).toBeNull();
  });

  it("inviting with a role links an unclaimed card with that name, or makes one", async () => {
    await db.insert(members).values([
      { id: "memkarl001", name: "Karl", role: "member" },
      { id: "memnina001", name: "Nina", role: "member" },
    ]);
    expect(await cardForInvitee(db, "memkarl001", "karl", "Ehemann", "memsam0001")).toBe("perkarl001");
    expect((await myCard(db, "memkarl001", "Karl")).person).toEqual({ id: "perkarl001", name: "Karl", relation: "Ehemann" });
    const nina = await cardForInvitee(db, "memnina001", "Nina", "Cousine", "memsam0001");
    expect(nina).not.toBe("perkarl001");
    expect((await myCard(db, "memnina001", "Nina")).person?.relation).toBe("Cousine");
  });
});
