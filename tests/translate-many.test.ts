import { beforeAll, describe, expect, it } from "vitest";
import { openLocalDb, type Db } from "@/lib/db/client";
import { memories, translations } from "@/lib/db/schema";
import { cachedTranslations, cardRefs, cardSources, hashText, threadRefs, threadSources } from "@/lib/translate";

/**
 * The timeline asks for the kept translations of thousands of texts at once (lib/translate.ts
 * cachedTranslations): one read per thousand items, and, for the words a page already holds,
 * no second read of them. What comes back must be the same either way.
 */
const MANY = 1205;
let db: Db;
const cards: { id: string; title: string | null; text: string }[] = [];

beforeAll(async () => {
  db = await openLocalDb();
  for (let i = 0; i < MANY; i++) {
    const id = `many${String(i).padStart(5, "0")}`;
    cards.push({ id, title: i % 3 === 0 ? `Titel ${i}` : null, text: `Ein Abend am Wasser, Nummer ${i}.` });
  }
  for (let at = 0; at < cards.length; at += 300) {
    await db.insert(memories).values(cards.slice(at, at + 300).map((card) => ({ ...card, kind: "photo" as const })));
  }
  await db.insert(memories).values({
    id: "manychat01",
    kind: "chat",
    text: "",
    thread: [
      { at: null, from: "Lena", own: false, text: "Wo seid ihr?" },
      { at: null, from: "Karl", own: false, text: "Am Strand." },
      { at: null, from: "Lena", own: false, text: "Ich komme." },
    ],
  });
  const rows = cards.map((card) => ({ kind: "memory.text" as const, sourceId: card.id, lang: "he" as const, sourceHash: hashText(card.text), text: `ערב ליד המים ${card.id}` }));
  // One kept from older words: no longer the translation of what is written now.
  rows[7] = { ...rows[7], sourceHash: hashText("other words") };
  for (let at = 0; at < rows.length; at += 300) await db.insert(translations).values(rows.slice(at, at + 300));
  await db.insert(translations).values({ kind: "memory.message", sourceId: "manychat01-1", lang: "he", sourceHash: hashText("Am Strand."), text: "בחוף." });
});

describe("kept translations of many texts", () => {
  it("finds them past a thousand items, and leaves out one made from older words", async () => {
    const kept = await cachedTranslations(db, cardRefs(cards), "he");
    expect(kept.get(`memory.text:${cards[0].id}`)).toBe(`ערב ליד המים ${cards[0].id}`);
    expect(kept.get(`memory.text:${cards[MANY - 1].id}`)).toBe(`ערב ליד המים ${cards[MANY - 1].id}`);
    expect(kept.has(`memory.text:${cards[7].id}`)).toBe(false);
    // Titles have no translation kept yet.
    expect(kept.has(`memory.title:${cards[0].id}`)).toBe(false);
    expect(kept.size).toBe(MANY - 1);
  });

  it("gives the same with the words the page already holds", async () => {
    const read = await cachedTranslations(db, cardRefs(cards), "he");
    const held = await cachedTranslations(db, cardRefs(cards), "he", cardSources(cards));
    expect(held).toEqual(read);
  });

  it("judges by the words held, when they are newer than what was read", async () => {
    const changed = [{ ...cards[0], text: "Ganz andere Worte." }];
    const kept = await cachedTranslations(db, cardRefs(changed), "he", cardSources(changed));
    expect(kept.has(`memory.text:${cards[0].id}`)).toBe(false);
  });

  it("finds a chat's first messages from the thread the page holds", async () => {
    const chat = { id: "manychat01", thread: [{ text: "Wo seid ihr?" }, { text: "Am Strand." }, { text: "Ich komme." }] };
    const refs = threadRefs(chat.id, chat.thread, 2);
    expect(refs.map((ref) => ref.id)).toEqual(["manychat01-0", "manychat01-1"]);
    const kept = await cachedTranslations(db, refs, "he", threadSources([chat], 2));
    expect(kept.get("memory.message:manychat01-1")).toBe("בחוף.");
    expect(kept.has("memory.message:manychat01-0")).toBe(false);
    expect(await cachedTranslations(db, refs, "he")).toEqual(kept);
  });
});
