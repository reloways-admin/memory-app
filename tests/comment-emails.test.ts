import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { commentHearts, comments, hearts, members, memories, noteHearts, notes, settings } from "@/lib/db/schema";
import { sendHeartSummaries } from "@/lib/heart-send";
import { heartsEmail, namesList, repliesEmail, targetWords } from "@/lib/reply-mail";
import { sendReplyEmails, sendWaitingReplies } from "@/lib/reply-send";

/**
 * Emails about comments on what someone added, at most one an hour (lib/reply-send.ts), and the
 * daily email with the hearts (lib/heart-send.ts), as the family asked on 2026-12-17.
 */
const T = (minute: number, second = 0) => new Date(Date.UTC(2026, 11, 10, 9, minute, second));
const MIRIAM = "ceMiriam01";
const LENA = "ceLena0001";
const ANNA = "ceAnna0001";
const KARL = "ceKarl0001";
const SITE = "https://site.test";

let db: Db;
const sent: { to: string; subject: string; html: string }[] = [];
const send = async (to: string, subject: string, html: string) => {
  sent.push({ to, subject, html });
  return true;
};

beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(settings).values({ id: 1, name: "Ruth", defaultLang: "de", calmOn: true }).onConflictDoNothing();
  await db.insert(members).values([
    { id: MIRIAM, name: "Miriam", role: "member", email: "miriam@example.test", lang: "de" },
    { id: LENA, name: "Lena", role: "member", email: "lena@example.test", lang: "en" },
    { id: ANNA, name: "Anna", role: "member", email: "anna@example.test", lang: "he", heartEmail: false },
    { id: KARL, name: "Karl", role: "member" },
  ]);
  await db.insert(memories).values([
    { id: "cephoto001", kind: "photo", authorId: MIRIAM, title: "Am See", createdAt: T(0) },
    { id: "cestory001", kind: "story", authorId: MIRIAM, title: "Der erste Winter", text: "Es schneite drei Tage lang.", createdAt: T(0) },
    { id: "cephoto002", kind: "photo", authorId: LENA, createdAt: T(0) },
  ]);
});

describe("an email about comments on what someone added", () => {
  it("goes to whoever added it, in their language, with the words and a button to it", async () => {
    sent.length = 0;
    await db.insert(comments).values({ id: "cecomment01", memoryId: "cephoto001", memberId: LENA, text: "Was für ein Tag.", createdAt: T(1) });
    expect(await sendReplyEmails(db, { kind: "memory", id: "cecomment01", site: SITE, send, now: T(1, 5) })).toEqual({ sent: 1 });
    expect(sent.map(({ to, subject }) => ({ to, subject }))).toEqual([{ to: "miriam@example.test", subject: "Lena hat dein Foto kommentiert" }]);
    expect(sent[0].html).toContain("Was für ein Tag.");
    expect(sent[0].html).toContain("Zum Foto „Am See“");
    expect(sent[0].html).toContain(`${SITE}/m/cephoto001`);
    expect(sent[0].html).toContain("?what=replies");
  });

  it("not to whoever comments on what they added themselves", async () => {
    sent.length = 0;
    await db.insert(comments).values({ id: "cecomment02", memoryId: "cephoto002", memberId: LENA, text: "Meins.", createdAt: T(2) });
    expect(await sendReplyEmails(db, { kind: "memory", id: "cecomment02", site: SITE, send, now: T(2, 5) })).toEqual({ sent: 0 });
    expect(sent).toEqual([]);
  });

  it("what comes within the hour goes together in the next one, a personal comment only to whoever may see it", async () => {
    sent.length = 0;
    await db.insert(comments).values([
      { id: "cecomment03", memoryId: "cestory001", memberId: ANNA, text: "Ich erinnere mich.", createdAt: T(10) },
      { id: "cecomment04", memoryId: "cephoto001", memberId: KARL, text: "Danke.", createdAt: T(20) },
      // Personal, and the selection is on: Miriam sees only the selection, so it is not hers to read.
      { id: "cecomment05", memoryId: "cephoto001", memberId: ANNA, text: "Nur für mich.", personal: true, createdAt: T(21) },
    ]);
    expect(await sendReplyEmails(db, { kind: "memory", id: "cecomment03", site: SITE, send, now: T(10, 5) })).toEqual({ sent: 0 });
    expect(await sendWaitingReplies(db, { site: SITE, send, now: T(62) })).toEqual({ sent: 1 });
    expect(sent.map(({ to, subject }) => ({ to, subject }))).toEqual([{ to: "miriam@example.test", subject: "2 neue Kommentare" }]);
    expect(sent[0].html).toContain("Ich erinnere mich.");
    expect(sent[0].html).toContain("Zur Geschichte „Der erste Winter“");
    expect(sent[0].html).toContain("Danke.");
    expect(sent[0].html).not.toContain("Nur für mich.");
  });

  it("someone let see everything reads the personal ones too", async () => {
    sent.length = 0;
    await db.update(members).set({ fullView: true }).where(eq(members.id, MIRIAM));
    await db.insert(comments).values({ id: "cecomment06", memoryId: "cephoto001", memberId: ANNA, text: "Auch persönlich.", personal: true, createdAt: T(130) });
    expect(await sendReplyEmails(db, { kind: "memory", id: "cecomment06", site: SITE, send, now: T(130, 5) })).toEqual({ sent: 1 });
    expect(sent[0].html).toContain("Auch persönlich.");
    await db.update(members).set({ fullView: false }).where(eq(members.id, MIRIAM));
  });

  it("an email that could not go leaves what it held for the next one", async () => {
    sent.length = 0;
    await db.insert(comments).values({ id: "cecomment07", memoryId: "cephoto001", memberId: LENA, text: "Noch einmal.", createdAt: T(200) });
    expect(await sendReplyEmails(db, { kind: "memory", id: "cecomment07", site: SITE, send: async () => false, now: T(200, 5) })).toEqual({ sent: 0 });
    expect(await sendWaitingReplies(db, { site: SITE, send, now: T(205) })).toEqual({ sent: 1 });
    expect(sent[0].html).toContain("Noch einmal.");
  });
});

describe("the daily email with the hearts", () => {
  const DAY = (hour: number) => new Date(Date.UTC(2026, 11, 11, hour));

  it("one email to whoever got hearts from others: who, on what; none for each heart, none to who turned it off", async () => {
    sent.length = 0;
    await db.insert(notes).values({ id: "cenote0001", memberId: MIRIAM, text: "Für immer im Herzen.", createdAt: DAY(1) });
    await db.insert(hearts).values([
      { memoryId: "cephoto001", memberId: LENA, createdAt: DAY(2) },
      { memoryId: "cephoto001", memberId: KARL, createdAt: DAY(3) },
      // Her own heart is not news to her.
      { memoryId: "cestory001", memberId: MIRIAM, createdAt: DAY(3) },
      // Anna turned this email off: nothing goes to her.
      { memoryId: "cephoto002", memberId: ANNA, createdAt: DAY(3) },
    ]);
    await db.insert(noteHearts).values({ noteId: "cenote0001", memberId: ANNA, createdAt: DAY(4) });
    await db.insert(commentHearts).values({ commentId: "cecomment01", memberId: MIRIAM, createdAt: DAY(5) });
    expect(await sendHeartSummaries(db, { site: SITE, send, now: DAY(8) })).toEqual({ sent: 2 });
    const miriam = sent.find((one) => one.to === "miriam@example.test")!;
    expect(miriam.subject).toBe("3 neue Herzen");
    expect(miriam.html).toContain("Lena und Karl");
    expect(miriam.html).toContain("zum Foto „Am See“");
    expect(miriam.html).toContain(`${SITE}/notes/cenote0001`);
    expect(miriam.html).toContain("?what=hearts");
    // Lena: Miriam's heart on her comment, and Anna's on her photo.
    const lena = sent.find((one) => one.to === "lena@example.test")!;
    expect(lena.subject).toBe("2 new hearts");
    expect(lena.html).toContain("on your comment “Was für ein Tag.”");
    expect(sent.some((one) => one.to === "anna@example.test")).toBe(false);
  });

  it("the next day only what came since", async () => {
    sent.length = 0;
    expect(await sendHeartSummaries(db, { site: SITE, send, now: DAY(32) })).toEqual({ sent: 0 });
    await db.insert(hearts).values({ memoryId: "cestory001", memberId: ANNA, createdAt: DAY(40) });
    expect(await sendHeartSummaries(db, { site: SITE, send, now: DAY(56) })).toEqual({ sent: 1 });
    expect(sent.map(({ to, subject }) => ({ to, subject }))).toEqual([{ to: "miriam@example.test", subject: "Ein neues Herz" }]);
  });
});

describe("the emails' words", () => {
  it("say what a comment is on, in each language", () => {
    const one = (lang: "he" | "de" | "en") =>
      repliesEmail(lang, { place: "Ruth", items: [{ why: "memory", on: "video", who: "Lena", words: "<b>Hallo</b>", target: "Sommer", url: `${SITE}/m/x` }], offUrl: `${SITE}/off` });
    expect(one("he").subject).toBe("תגובה מאת Lena לסרטון שלך");
    expect(one("de").subject).toBe("Lena hat dein Video kommentiert");
    expect(one("en").subject).toBe("Lena commented on your video");
    expect(one("en").html).toContain("&lt;b&gt;Hallo&lt;/b&gt;");
    expect(one("he").html).toContain("על הסרטון «Sommer»");
  });

  it("name who left hearts as people say it, and keep titles short", () => {
    expect(namesList("he", ["רות", "לנה"])).toBe("רות ולנה");
    expect(namesList("en", ["Ruth", "Lena", "Anna"])).toBe("Ruth, Lena, and Anna");
    expect(heartsEmail("he", { place: "Ruth", items: [{ on: "photo", names: ["לנה"], target: "", url: `${SITE}/m/x` }], offUrl: `${SITE}/off` }).subject).toBe("לב חדש");
    expect(targetWords(null, "a ".repeat(80))).toMatch(/^(a ){29}a…$/);
    expect(targetWords("Title", "words")).toBe("Title");
  });
});
