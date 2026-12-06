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
  it("finds the card by any of its names, keeps its own words, or takes the card chosen", async () => {
    await db.insert(people).values([
      { id: "perruth001", name: "רות", names: { de: "Ruth", en: "Ruth" }, relation: "Freundin" },
      { id: "perdani001", name: "דניאל", names: {} },
      { id: "permiri001", name: "מרים" },
    ]);
    await db.insert(members).values([
      { id: "memruth001", name: "Ruth", role: "member" },
      { id: "memdani001", name: "Dan", role: "member" },
      { id: "memanna001", name: "Anna", role: "member" },
      { id: "memmiri001", name: "Miri", role: "member" },
    ]);
    // "Ruth" is «רות» in English: the same card, and its own words stay.
    expect(await cardForInvitee(db, "memruth001", "Ruth", "Nachbarin", "memsam0001")).toBe("perruth001");
    expect((await db.select().from(people).where(eq(people.id, "perruth001")))[0].relation).toBe("Freundin");
    // A name no card has, but the card chosen in the form: that one, its empty words filled in.
    expect(await cardForInvitee(db, "memdani001", "Dan", "Freund", "memsam0001", "perdani001")).toBe("perdani001");
    expect((await db.select().from(people).where(eq(people.id, "perdani001")))[0].relation).toBe("Freund");
    // Nobody called that, and no words about who they are: no card is made.
    const before = (await db.select().from(people)).length;
    expect(await cardForInvitee(db, "memanna001", "Anna", null, "memsam0001")).toBeNull();
    expect((await db.select().from(people)).length).toBe(before);
    // A card already someone's can't be chosen again: Miri gets her own («מרים» stays free).
    await db.update(members).set({ personId: "perruth001" }).where(eq(members.id, "memruth001"));
    const miri = await cardForInvitee(db, "memmiri001", "Miri", "Tante", "memsam0001", "perruth001");
    expect(miri).not.toBe("perruth001");
    expect(miri).not.toBe("permiri001");
  });
});
