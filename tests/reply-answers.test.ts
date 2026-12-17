import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { members, noteComments, notes, settings } from "@/lib/db/schema";
import { allReplies, noteThreads, replyRecipients } from "@/lib/note-replies";
import { replyEmail, MAIL_WORDS } from "@/lib/reply-mail";
import { sendReplyEmails, sendWaitingReplies } from "@/lib/reply-send";

/**
 * Answers under a reply to a note, one step in, as on Facebook (lib/note-replies.ts), and the email
 * when someone replies to your note or answers your reply (lib/reply-mail.ts, lib/reply-send.ts).
 */
const at = (minute: number) => new Date(Date.UTC(2026, 11, 8, 14, minute));
const DANIEL = "raDaniel01";
const LENA = "raLena0001";
const ANNA = "raAnna0001";
const KARL = "raKarl0001";

let db: Db;
beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(settings).values({ id: 1, name: "Ruth", defaultLang: "de" }).onConflictDoNothing();
  await db.insert(members).values([
    { id: DANIEL, name: "Daniel", role: "member", email: "daniel@example.test", lang: "he", names: { he: "דניאל" } },
    { id: LENA, name: "Lena", role: "member", email: "lena@example.test", lang: "en" },
    { id: ANNA, name: "Anna", role: "member", email: "anna@example.test", replyEmail: false },
    { id: KARL, name: "Karl", role: "member" },
  ]);
  await db.insert(notes).values({ id: "ranote0001", memberId: DANIEL, text: "Der erste Abend in Berlin, auf den Treppen bis zum Morgen.", createdAt: at(0) });
  await db.insert(noteComments).values([
    { id: "rareply001", noteId: "ranote0001", memberId: LENA, text: "Ich erinnere mich an die Treppen.", createdAt: at(1) },
    { id: "rareply002", noteId: "ranote0001", memberId: ANNA, text: "Danke, Daniel.", createdAt: at(2) },
    { id: "raanswer01", noteId: "ranote0001", parentId: "rareply001", memberId: DANIEL, text: "Lena, du warst auch da.", createdAt: at(3) },
    { id: "raanswer02", noteId: "ranote0001", parentId: "rareply001", memberId: KARL, text: "Daniel, ich auch!", createdAt: at(4) },
  ]);
});

describe("answers under a reply", () => {
  it("show under the reply they answer, oldest first; the note keeps only its replies", async () => {
    const thread = (await noteThreads(db, ["ranote0001"])).get("ranote0001")!;
    expect(thread.replies.map((reply) => reply.id)).toEqual(["rareply001", "rareply002"]);
    expect(thread.replies[0].answers.map((one) => [one.id, one.parentId, one.memberName])).toEqual([
      ["raanswer01", "rareply001", "Daniel"],
      ["raanswer02", "rareply001", "Karl"],
    ]);
    expect(thread.replies[1].answers).toEqual([]);
    expect(thread.replies[0].parentId).toBeNull();
  });

  it("are all translated with the replies", async () => {
    const threads = await noteThreads(db, ["ranote0001"]);
    expect(allReplies(threads).map((reply) => reply.id)).toEqual(["rareply001", "raanswer01", "raanswer02", "rareply002"]);
  });

  it("go with the reply they answer", async () => {
    await db.insert(noteComments).values([
      { id: "rareply009", noteId: "ranote0001", memberId: LENA, text: "Gleich weg.", createdAt: at(9) },
      { id: "raanswer09", noteId: "ranote0001", parentId: "rareply009", memberId: KARL, text: "Schade.", createdAt: at(10) },
    ]);
    await db.delete(noteComments).where(eq(noteComments.id, "rareply009"));
    expect(await db.select().from(noteComments).where(eq(noteComments.id, "raanswer09"))).toEqual([]);
  });
});

describe("who gets an email about a new reply", () => {
  it("the note's writer, and whoever is answered: one email each, never the writer of the reply", () => {
    expect(replyRecipients({ by: LENA, noteWriter: DANIEL, answered: null })).toEqual([{ memberId: DANIEL, why: "note" }]);
    expect(replyRecipients({ by: KARL, noteWriter: DANIEL, answered: LENA })).toEqual([
      { memberId: LENA, why: "answer" },
      { memberId: DANIEL, why: "note" },
    ]);
    // Daniel answered on his own note: Lena hears, Daniel doesn't.
    expect(replyRecipients({ by: DANIEL, noteWriter: DANIEL, answered: LENA })).toEqual([{ memberId: LENA, why: "answer" }]);
    // Someone answering the note's writer: one email, the nearer reason.
    expect(replyRecipients({ by: KARL, noteWriter: DANIEL, answered: DANIEL })).toEqual([{ memberId: DANIEL, why: "answer" }]);
    expect(replyRecipients({ by: DANIEL, noteWriter: DANIEL, answered: null })).toEqual([]);
    expect(replyRecipients({ by: LENA, noteWriter: null, answered: LENA })).toEqual([]);
  });
});

describe("the email", () => {
  const input = { who: "Lena", place: "Ruth", words: "Ich erinnere mich.\nAn alles.", note: "Der erste Abend in Berlin…", url: "https://site.test/wall#note-x", offUrl: "https://site.test/news/off/t?what=replies" };

  it("says who and why, in the reader's language", () => {
    expect(replyEmail("he", { ...input, why: "note" }).subject).toBe("תגובה מאת Lena לפתק שלך");
    expect(replyEmail("he", { ...input, why: "answer" }).subject).toBe("תשובה מאת Lena לתגובה שלך");
    expect(replyEmail("de", { ...input, why: "note" }).subject).toBe("Lena hat auf deine Notiz geantwortet");
    expect(replyEmail("en", { ...input, why: "answer" }).subject).toBe("Lena answered your reply");
  });

  it("has the words, the note, a button to it and the way to stop, and no sign-in link", () => {
    const { html } = replyEmail("he", { ...input, why: "note" });
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("Ich erinnere mich.<br>An alles.");
    expect(html).toContain("על הפתק «Der erste Abend in Berlin…»");
    expect(html).toContain('href="https://site.test/wall#note-x"');
    expect(html).toContain('href="https://site.test/news/off/t?what=replies"');
    expect(html).not.toContain("/join");
    expect(html).not.toContain("/auth");
  });

  it("keeps long words short, and writes nothing as HTML", () => {
    const long = replyEmail("en", { ...input, why: "note", words: "a".repeat(MAIL_WORDS + 50) }).html;
    expect(long).toContain(`${"a".repeat(MAIL_WORDS)}…`);
    expect(replyEmail("en", { ...input, why: "note", words: '<b>"hi"</b>' }).html).toContain("&lt;b&gt;&quot;hi&quot;&lt;/b&gt;");
  });
});

describe("sending it", () => {
  // A day later, on a note of its own: each email looks back only so far.
  const T = (minute: number, second = 0) => new Date(Date.UTC(2026, 11, 9, 10, minute, second));
  const sent: { to: string; subject: string }[] = [];
  const send = async (to: string, subject: string) => {
    sent.push({ to, subject });
    return true;
  };

  it("goes to the note's writer and the one answered, each in their language; at most one an hour, the rest with the next", async () => {
    await db.insert(notes).values({ id: "ranote0002", memberId: DANIEL, text: "Der Sommer am See.", createdAt: T(0) });
    await db.insert(noteComments).values({ id: "rareply101", noteId: "ranote0002", memberId: LENA, text: "Und das Boot!", createdAt: T(1) });
    expect(await sendReplyEmails(db, { kind: "note", id: "rareply101", site: "https://site.test", send, now: T(1, 5) })).toEqual({ sent: 1 });
    expect(sent).toEqual([{ to: "daniel@example.test", subject: "תגובה מאת Lena לפתק שלך" }]);
    // Each gets a link to stop these emails: the token is made once.
    const tokens = await db.select({ token: members.newsToken }).from(members).where(eq(members.id, DANIEL));
    expect(tokens[0].token).toMatch(/^[A-Za-z0-9_-]{40,64}$/);

    sent.length = 0;
    // Karl answers Lena's reply: Lena hears at once; Daniel heard a minute ago, so his waits.
    await db.insert(noteComments).values({ id: "raanswer101", noteId: "ranote0002", parentId: "rareply101", memberId: KARL, toMemberId: LENA, text: "Lena, das Boot war meins.", createdAt: T(2) });
    expect(await sendReplyEmails(db, { kind: "note", id: "raanswer101", site: "https://site.test", send, now: T(2, 5) })).toEqual({ sent: 1 });
    expect(sent).toEqual([{ to: "lena@example.test", subject: "Karl answered your reply" }]);

    sent.length = 0;
    // Within the hour, still nothing; after it, the run every quarter of an hour sends what waited.
    expect(await sendWaitingReplies(db, { site: "https://site.test", send, now: T(45) })).toEqual({ sent: 0 });
    expect(await sendWaitingReplies(db, { site: "https://site.test", send, now: T(62) })).toEqual({ sent: 1 });
    expect(sent).toEqual([{ to: "daniel@example.test", subject: "תגובה מאת Karl לפתק שלך" }]);
    sent.length = 0;
    expect(await sendWaitingReplies(db, { site: "https://site.test", send, now: T(80) })).toEqual({ sent: 0 });
  });

  it("not to who turned it off or has no email", async () => {
    sent.length = 0;
    // Lena answers Anna (who turned the email off), then Karl (no email address), on Lena's own note: nobody.
    await db.insert(notes).values({ id: "ranote0003", memberId: LENA, text: "Der Winter.", createdAt: T(100) });
    await db.insert(noteComments).values([
      { id: "rareply102", noteId: "ranote0003", memberId: ANNA, text: "Kalt!", createdAt: T(101) },
      { id: "rareply103", noteId: "ranote0003", memberId: KARL, text: "Schnee!", createdAt: T(102) },
      { id: "raanswer102", noteId: "ranote0003", parentId: "rareply102", memberId: LENA, toMemberId: ANNA, text: "Anna, ja.", createdAt: T(103) },
      { id: "raanswer103", noteId: "ranote0003", parentId: "rareply103", memberId: LENA, toMemberId: KARL, text: "Karl!", createdAt: T(104) },
    ]);
    expect(await sendReplyEmails(db, { kind: "note", id: "raanswer102", site: "https://site.test", send, now: T(103, 5) })).toEqual({ sent: 0 });
    expect(await sendReplyEmails(db, { kind: "note", id: "raanswer103", site: "https://site.test", send, now: T(104, 5) })).toEqual({ sent: 0 });
    expect(sent).toEqual([]);
  });

  it("a writer who no longer comes in gets nothing", async () => {
    sent.length = 0;
    await db.update(members).set({ revokedAt: T(200) }).where(eq(members.id, DANIEL));
    await db.insert(noteComments).values({ id: "rareply104", noteId: "ranote0002", memberId: ANNA, text: "Schön.", createdAt: T(201) });
    expect(await sendReplyEmails(db, { kind: "note", id: "rareply104", site: "https://site.test", send, now: T(201, 5) })).toEqual({ sent: 0 });
    expect(sent).toEqual([]);
    await db.update(members).set({ revokedAt: null }).where(eq(members.id, DANIEL));
  });
});
