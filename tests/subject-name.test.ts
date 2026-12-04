import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { people, settings } from "@/lib/db/schema";
import { isSubjectCard, nameFromSubjectCard, nameSubjectCard } from "@/lib/subject-name";

describe("one place for the name of the person remembered (lib/subject-name.ts)", () => {
  let db: Db;
  const card = async () => (await db.select({ name: people.name, names: people.names }).from(people).where(eq(people.id, "subjectcard1")))[0];
  const place = async () => (await db.select({ name: settings.name, names: settings.names }).from(settings).where(eq(settings.id, 1)))[0];

  beforeAll(async () => {
    db = await openLocalDb();
    await db.insert(people).values([
      { id: "subjectcard1", name: "Ruth Adler", names: { de: "Ruth Adler", en: "Ruth Adler", he: "Ruth Adler" } },
      { id: "subjectother", name: "Lena", names: { he: "לנה" } },
    ]);
    await db.insert(settings).values({ id: 1, name: "Ruth Adler", names: { de: "Ruth Adler" }, defaultLang: "de", subjectPersonId: "subjectcard1" });
  });

  it("knows the card of the person remembered", async () => {
    expect(await isSubjectCard(db, "subjectcard1")).toBe(true);
    expect(await isSubjectCard(db, "subjectother")).toBe(false);
  });

  it("gives the card the names saved in Manage", async () => {
    await nameSubjectCard(db, "Ruth Adler", { de: "Ruth Adler", en: "Ruth Adler", he: " רות אדלר " });
    expect(await card()).toEqual({ name: "Ruth Adler", names: { de: "Ruth Adler", en: "Ruth Adler", he: "רות אדלר" } });
    // Nobody else's card changes.
    expect((await db.select({ names: people.names }).from(people).where(eq(people.id, "subjectother")))[0].names).toEqual({ he: "לנה" });
  });

  it("gives the place the names an admin saved on the card, leaving out empty ones", async () => {
    await nameFromSubjectCard(db, "Ruth Adler", { de: "Ruth Adler", en: "", he: "רות אדלר" });
    expect(await place()).toEqual({ name: "Ruth Adler", names: { de: "Ruth Adler", he: "רות אדלר" } });
  });

  it("does nothing to cards while the place has no card for them", async () => {
    await db.update(settings).set({ subjectPersonId: null }).where(eq(settings.id, 1));
    await nameSubjectCard(db, "Ruth", { he: "רות" });
    expect((await card()).names.he).toBe("רות אדלר");
    expect(await isSubjectCard(db, "subjectcard1")).toBe(false);
  });
});
