import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { comments, members, memories, people } from "@/lib/db/schema";
import { cachedTranslations, personRefs, sourceTexts, translateMissing, type Translator } from "@/lib/translate";
import { googleMapsUrl } from "@/lib/maps";
import type { Lang } from "@/lib/dates";

let db: Db;

/** Stands in for the AI: marks each text with the language it was "translated" into, and counts. */
function fakeTranslator() {
  const calls: { lang: Lang; keys: string[] }[] = [];
  const translate: Translator = async (items, lang) => {
    calls.push({ lang, keys: items.map((item) => item.key) });
    return items.map((item) => ({ key: item.key, sourceLang: "de", text: `[${lang}] ${item.text}` }));
  };
  return { calls, translate };
}

beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(members).values({ id: "owner1", name: "Daniel", role: "owner" });
  await db.insert(memories).values({ id: "mem00001", kind: "story", title: "Im Garten", text: "Ich helfe im Garten, vor allem beim Erdbeeren-Essen.", precision: "none", approx: false, authorId: "owner1" });
  await db.insert(comments).values([
    { id: "com00001", memoryId: "mem00001", memberId: "owner1", text: "היא סיפרה לי על זה כל כך הרבה פעמים." },
    { id: "com00002", memoryId: "mem00001", memberId: "owner1", text: "Sie hat mir davon so oft erzählt." },
  ]);
  await db.insert(people).values({ id: "per00001", name: "Lena", relation: "Enkelin" });
});

describe("translateMissing", () => {
  const refs = [
    { kind: "memory.title" as const, id: "mem00001" },
    { kind: "memory.text" as const, id: "mem00001" },
    { kind: "comment" as const, id: "com00001" },
    { kind: "comment" as const, id: "com00002" },
  ];

  it("asks only for what is missing, and never for words already in that language", async () => {
    const fake = fakeTranslator();
    const done = await translateMissing(db, refs, "he", fake.translate);
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0].keys.sort()).toEqual(["comment:com00002", "memory.text:mem00001", "memory.title:mem00001"]);
    // The Hebrew comment shows as written; the others as translated.
    expect(done.get("comment:com00001")).toBe("היא סיפרה לי על זה כל כך הרבה פעמים.");
    expect(done.get("comment:com00002")).toBe("[he] Sie hat mir davon so oft erzählt.");
  });

  it("keeps translations for everyone: a second reader causes no call", async () => {
    const fake = fakeTranslator();
    await translateMissing(db, refs, "he", fake.translate);
    expect(fake.calls).toHaveLength(0);
    const kept = await cachedTranslations(db, refs, "he");
    expect(kept.get("memory.text:mem00001")).toBe("[he] Ich helfe im Garten, vor allem beim Erdbeeren-Essen.");
  });

  it("translates again when the words change", async () => {
    await db.update(memories).set({ text: "Ich helfe im Garten." }).where(eq(memories.id, "mem00001"));
    const fake = fakeTranslator();
    const done = await translateMissing(db, refs, "he", fake.translate);
    expect(fake.calls[0].keys).toEqual(["memory.text:mem00001"]);
    expect(done.get("memory.text:mem00001")).toBe("[he] Ich helfe im Garten.");
  });

  it("each language is kept apart", async () => {
    const fake = fakeTranslator();
    await translateMissing(db, refs, "en", fake.translate);
    expect(fake.calls[0].lang).toBe("en");
    expect((await cachedTranslations(db, refs, "en")).get("comment:com00001")).toBe("[en] היא סיפרה לי על זה כל כך הרבה פעמים.");
  });

  it("reads what is written about a person, leaving empty fields out", async () => {
    const sources = await sourceTexts(db, personRefs("per00001"));
    expect([...sources.entries()]).toEqual([["person.relation:per00001", "Enkelin"]]);
  });
});

describe("googleMapsUrl", () => {
  it("opens the camera's point when there is one, else searches the name", () => {
    expect(googleMapsUrl({ lat: 53.8655, lng: 10.6866, name: "Lübeck" })).toBe("https://www.google.com/maps/search/?api=1&query=53.865500%2C10.686600");
    expect(googleMapsUrl({ lat: null, lng: null, name: "Lübeck" })).toBe("https://www.google.com/maps/search/?api=1&query=L%C3%BCbeck");
  });
});
