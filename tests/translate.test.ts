import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { comments, linkInbox, members, memories, momentInbox, notes, people } from "@/lib/db/schema";
import { cachedTranslations, memoryRefs, personRefs, readableRefs, sourceTexts, tagsFrom, tagsText, threadRefs, translateMissing, type TextRef, type Translator } from "@/lib/translate";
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

describe("waiting words (To review)", () => {
  const link: TextRef[] = [
    { kind: "link.words", id: "lnk00001" },
    { kind: "link.why", id: "lnk00001" },
  ];
  const messages: TextRef[] = [0, 1, 2].map((index) => ({ kind: "moment.message", id: `mom00001-${index}` }));

  beforeAll(async () => {
    await db.insert(members).values({ id: "member2", name: "Anna", role: "member" });
    await db.insert(linkInbox).values({ id: "lnk00001", ownerId: "owner1", targetKind: "memory", targetId: "mem00001", chatApp: "telegram", words: "Ein Sommertag am Strand", why: "Am selben Tag geschickt" });
    await db.insert(momentInbox).values({
      id: "mom00001",
      ownerId: "owner1",
      chatApp: "telegram",
      title: "Abend am See",
      thread: [
        { at: null, from: "Ruth", own: true, text: "Kommst du heute?" },
        { at: null, from: "Lena", own: false, photo: { full: "m/mem00001/full.jpg", thumb: "m/mem00001/thumb.jpg", width: 10, height: 10 } },
        { at: null, from: "Lena", own: false, text: "Ja, um acht." },
      ],
    });
  });

  it("someone who sees only the selection: only the words of what they may see", async () => {
    await db.insert(memories).values([
      { id: "selin001", kind: "story", title: "In der Auswahl", text: "Für alle", calm: "in" },
      { id: "pers0001", kind: "photo", title: "Persönlich", text: "Nur im persönlichen Bereich", calm: "personal" },
    ]);
    const refs: TextRef[] = [
      { kind: "memory.title", id: "selin001" },
      { kind: "memory.title", id: "pers0001" },
      { kind: "memory.text", id: "pers0001" },
      { kind: "person.about", id: "anyone01" },
      { kind: "note", id: "wall0001" },
      { kind: "note", id: "wall0002" },
    ];
    await db.insert(notes).values([
      { id: "wall0001", memberId: "owner1", text: "Für alle an der Wand" },
      { id: "wall0002", memberId: "owner1", text: "Nur persönlich", personal: true },
    ]);
    expect(await readableRefs(db, refs, "member2", { id: "member2", admin: false, closed: true })).toEqual([refs[0], refs[4]]);
    expect(await readableRefs(db, refs, "member2", { id: "member2", admin: false, closed: false })).toEqual(refs);
  });

  it("only their bringer may have them translated (and so read them)", async () => {
    const family = [{ kind: "memory.title" as const, id: "mem00001" }];
    expect(await readableRefs(db, [...family, ...link, ...messages], "owner1")).toHaveLength(6);
    expect(await readableRefs(db, [...family, ...link, ...messages], "member2")).toEqual(family);
  });

  it("reads a chat message by its place in the thread, and skips a photo without words", async () => {
    const texts = await sourceTexts(db, [...link, ...messages]);
    expect(texts.get("link.words:lnk00001")).toBe("Ein Sommertag am Strand");
    expect(texts.get("moment.message:mom00001-0")).toBe("Kommst du heute?");
    expect(texts.has("moment.message:mom00001-1")).toBe(false);
    expect(texts.get("moment.message:mom00001-2")).toBe("Ja, um acht.");
  });

  it("a message taken out of the thread is never shown with another's translation", async () => {
    const fake = fakeTranslator();
    await translateMissing(db, messages, "he", fake.translate);
    // The photo (place 1) is taken out: "Ja, um acht." moves to place 1.
    const [row] = await db.select().from(momentInbox).where(eq(momentInbox.id, "mom00001"));
    await db.update(momentInbox).set({ thread: row.thread.filter((_, index) => index !== 1) }).where(eq(momentInbox.id, "mom00001"));
    const again = fakeTranslator();
    const done = await translateMissing(db, messages, "he", again.translate);
    expect(again.calls[0].keys).toEqual(["moment.message:mom00001-1"]);
    expect(done.get("moment.message:mom00001-1")).toBe("[he] Ja, um acht.");
    expect(done.has("moment.message:mom00001-2")).toBe(false);
  });
});

describe("a published chat moment", () => {
  beforeAll(async () => {
    await db.insert(memories).values({
      id: "chat0001",
      kind: "chat",
      title: "Am Abend",
      text: "",
      precision: "none",
      approx: false,
      authorId: "owner1",
      thread: [
        { at: null, from: "Ruth", own: true, text: "Bist du schon da?" },
        { at: null, from: "Lena", own: false, photo: { full: "m/mem00001/full.jpg", thumb: "m/mem00001/thumb.jpg", width: 10, height: 10 } },
        { at: null, from: "Lena", own: false, text: "Gleich!" },
      ],
    });
  });

  it("its messages with words are translated one by one, for every member", async () => {
    const [row] = await db.select().from(memories).where(eq(memories.id, "chat0001"));
    const refs = threadRefs(row.id, row.thread);
    expect(refs.map((ref) => ref.id)).toEqual(["chat0001-0", "chat0001-2"]);
    expect(await readableRefs(db, refs, "member2")).toEqual(refs);
    const fake = fakeTranslator();
    const done = await translateMissing(db, refs, "he", fake.translate);
    expect(done.get("memory.message:chat0001-0")).toBe("[he] Bist du schon da?");
    expect(done.get("memory.message:chat0001-2")).toBe("[he] Gleich!");
  });
});

describe("a memory's keywords", () => {
  beforeAll(async () => {
    await db.insert(memories).values({
      id: "tags0001",
      kind: "photo",
      title: "בגינה של סבתא",
      text: "",
      tags: ["גינה", " קיץ ", "", "ארוחה"],
      precision: "none",
      approx: false,
      authorId: "owner1",
    });
  });

  it("are translated as one list with the memory's other words", async () => {
    expect(memoryRefs("tags0001").map((ref) => ref.kind)).toContain("memory.tags");
    const sources = await sourceTexts(db, [{ kind: "memory.tags", id: "tags0001" }]);
    expect(sources.get("memory.tags:tags0001")).toBe("גינה, קיץ, ארוחה");
    const fake = fakeTranslator();
    const done = await translateMissing(db, memoryRefs("tags0001"), "de", fake.translate);
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0].keys.sort()).toEqual(["memory.tags:tags0001", "memory.title:tags0001"]);
    expect(done.get("memory.tags:tags0001")).toBe("[de] גינה, קיץ, ארוחה");
  });

  it("already in the reader's language, need no call", async () => {
    const fake = fakeTranslator();
    const done = await translateMissing(db, [{ kind: "memory.tags", id: "tags0001" }], "he", fake.translate);
    expect(fake.calls).toHaveLength(0);
    expect(done.get("memory.tags:tags0001")).toBe("גינה, קיץ, ארוחה");
  });

  it("are translated again when they change", async () => {
    await db.update(memories).set({ tags: ["גינה", "ים"] }).where(eq(memories.id, "tags0001"));
    const fake = fakeTranslator();
    await translateMissing(db, [{ kind: "memory.tags", id: "tags0001" }], "de", fake.translate);
    expect(fake.calls[0].keys).toEqual(["memory.tags:tags0001"]);
  });

  it("are split again to show, each once", () => {
    expect(tagsText([" Garten ", "", "Sommer"])).toBe("Garten, Sommer");
    expect(tagsFrom("Garten, Sommer, Essen, Kuchen")).toEqual(["Garten", "Sommer", "Essen", "Kuchen"]);
    expect(tagsFrom("garden,  summer., Summer、dinner\ncake")).toEqual(["garden", "summer", "dinner", "cake"]);
    expect(tagsFrom(" , ")).toEqual([]);
    expect(tagsFrom("a, b, c, d, e, f, g, h, i, j")).toHaveLength(8);
  });

  it("a viewer who may not see the memory may not have them translated", async () => {
    await db.update(memories).set({ calm: "personal" }).where(eq(memories.id, "tags0001"));
    const reach = { id: "member2", admin: false, closed: true };
    expect(await readableRefs(db, [{ kind: "memory.tags", id: "tags0001" }], "member2", reach)).toEqual([]);
  });
});
