import { beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const outbox = vi.hoisted(() => [] as { to: string; subject: string; html: string }[]);
vi.mock("@/lib/mail", () => ({
  mailConfig: () => true,
  sendHtml: async (to: string, subject: string, html: string) => {
    outbox.push({ to, subject, html });
    return true;
  },
}));
import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { comments, hearts, mailPhotos, members, memories, notes, settings } from "@/lib/db/schema";
import { mailPhotoFile, sendNews, whatsNew } from "@/lib/news";
import { dueForNews, firstWords, newsCount, newsEmail, newsTotal, type News } from "@/lib/news-mail";

const week: News = {
  photos: 23,
  videos: 0,
  voices: 2,
  stories: 0,
  moments: 1,
  comments: 4,
  hearts: 0,
  wall: 0,
  authors: [{ name: "Lena", n: 20 }, { name: "Daniel", n: 6 }],
  named: ["Sommer auf Sylt · 1992"],
};
const nothing: News = { photos: 0, videos: 0, voices: 0, stories: 0, moments: 0, comments: 0, hearts: 0, wall: 0, authors: [], named: [] };

describe("the weekly email with what's new", () => {
  it("goes out at most once a week", () => {
    const now = new Date("2026-12-06T08:00:00Z");
    expect(dueForNews(null, now)).toBe(true);
    expect(dueForNews(new Date("2026-11-29T08:00:00Z"), now)).toBe(true);
    // A run a little early in the hour still counts as a week.
    expect(dueForNews(new Date("2026-11-29T08:40:00Z"), now)).toBe(true);
    expect(dueForNews(new Date("2026-12-03T08:00:00Z"), now)).toBe(false);
  });

  it("counts the memories for the subject, and anything new for whether it goes out", () => {
    expect(newsTotal(week)).toBe(26);
    expect(newsCount(week)).toBe(30);
    expect(newsCount({ ...nothing, hearts: 1 })).toBe(1);
    expect(newsCount(nothing)).toBe(0);
  });

  it("says what came in, who added it and the days that got a name, in the reader's language", () => {
    const de = newsEmail("de", "Ruth", week, "https://example.org", "https://example.org/news/off/abc");
    expect(de.subject).toBe("Diese Woche 26 neue Erinnerungen · Ruth");
    expect(de.lines).toEqual(["23 Fotos", "2 Aufnahmen und Sprachnachrichten", "1 Moment aus einem Chat", "4 neue Kommentare"]);
    expect(de.html).toContain("Hinzugefügt von Lena (20), Daniel (6)");
    expect(de.html).toContain("Sommer auf Sylt · 1992");
    expect(de.html).toContain('href="https://example.org/news/off/abc"');
    const he = newsEmail("he", "רות", { ...week, photos: 1, voices: 0, moments: 0, comments: 0 }, "https://example.org", "https://example.org/off");
    expect(he.subject).toBe("השבוע נוסף זיכרון אחד · רות");
    expect(he.html).toContain('dir="rtl"');
    expect(he.lines).toEqual(["תמונה אחת"]);
  });

  it("lists videos apart, and notes on the wall, comments and hearts", () => {
    const he = newsEmail("he", "רות", { ...nothing, photos: 3, videos: 2, wall: 1, comments: 1, hearts: 5 }, "https://example.org", "https://example.org/off");
    expect(he.lines).toEqual(["3 תמונות", "2 סרטונים", "פתק אחד בקיר הפתקים", "תגובה חדשה אחת", "5 לבבות חדשים"]);
    expect(he.subject).toBe("השבוע נוספו 5 זיכרונות · רות");
    // A week of only comments and hearts still has a subject.
    expect(newsEmail("he", "רות", { ...nothing, comments: 2, hearts: 1 }, "https://example.org", "https://example.org/off").subject).toBe("מה חדש השבוע · רות");
    expect(newsEmail("en", "Ruth", { ...nothing, hearts: 1 }, "https://example.org", "https://example.org/off").lines).toEqual(["1 new heart"]);
  });

  it("cuts long words at a word, on one line", () => {
    expect(firstWords("Kurz.", 20)).toBe("Kurz.");
    expect(firstWords("Eins zwei\ndrei vier fünf sechs sieben", 20)).toBe("Eins zwei drei vier…");
  });

  it("shows a look at each, with links, small photos and names kept safe", () => {
    const look = {
      ...nothing,
      photos: 9,
      videos: 2,
      stories: 1,
      comments: 1,
      hearts: 3,
      preview: {
        albums: [{ author: "<i>Lena</i>", photos: 9, videos: 2, first: "photo1", shots: [{ id: "photo1", src: "/p/w/abc.jpg", video: false, tall: 0.75 }] }],
        stories: [{ id: "story1", title: null, text: "<script>x</script> Am Morgen", author: "Daniel" }],
        voices: [],
        moments: [],
        notes: [],
        comments: [{ id: "photo1", title: "Sommer", kind: "photo", text: "Schön", author: "Karl" }],
        loved: { id: "photo1", title: null, kind: "photo" },
      },
    };
    const he = newsEmail("he", "רות", look, "https://example.org", "https://example.org/off");
    expect(he.html).toContain("&lt;i&gt;Lena&lt;/i&gt;</b> · 9 תמונות ו-2 סרטונים");
    expect(he.html).toContain('<img src="https://example.org/p/w/abc.jpg" width="84" height="63"');
    expect(he.html).toContain("לראות את כל ה-11 ‹");
    // No table around the small photos: it would widen the email on a phone.
    expect(he.html).not.toContain("<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\"><tr>");
    expect(he.html).toContain("<b>סיפור</b>");
    expect(he.html).not.toContain("<script>");
    expect(he.html).toContain("על „Sommer”");
    expect(he.html).toContain("הכי הרבה על תמונה");
    expect(he.html).toContain("לראות הכול");
    expect(he.html).toContain("להמשיך לקרוא ‹");
  });

  it("never lets a name break the email", () => {
    const mail = newsEmail("en", "Ruth", { ...week, authors: [{ name: "<b>Eve</b>", n: 1 }] }, "https://example.org", "https://example.org/off");
    expect(mail.html).toContain("&lt;b&gt;Eve&lt;/b&gt; (1)");
    expect(mail.html).not.toContain("<b>Eve</b>");
  });
});

describe("only the shared album, as each reader can see it (lib/news.ts)", () => {
  let db: Db;
  const at = (time: string) => new Date(`2026-12-04T${time}:00Z`);
  const since = at("00:00");

  beforeAll(async () => {
    process.env.APP_URL = "https://example.org";
    db = await openLocalDb();
    await db.insert(settings).values({ id: 1, name: "Ruth", defaultLang: "de", newsOn: true, calmOn: false });
    await db.insert(members).values([
      { id: "newsowner0001", name: "Miriam", role: "owner", email: "miriam@example.org", lang: "he" },
      { id: "newsmember001", name: "Lena", role: "member", email: "lena@example.org" },
      { id: "newsmember002", name: "Daniel", role: "member", email: "daniel@example.org", fullView: true },
      { id: "newsmember003", name: "Karl", role: "member", email: "karl@example.org", newsEmail: false },
      // Never chose a language: the one the place last showed her (lib/seen-lang.ts).
      { id: "newsmember004", name: "Anna", role: "member", email: "anna@example.org", seenLang: "en" },
    ]);
    await db.insert(memories).values([
      { id: "newsphoto0001", kind: "photo", authorId: "newsmember001", createdAt: at("10:00"), calm: "suggested" },
      { id: "newsphoto0002", kind: "photo", authorId: "newsowner0001", createdAt: at("10:00"), calm: "in", thumbPath: "m/newsphoto0002/thumb.jpg", width: 400, height: 300 },
      { id: "newsstory0001", kind: "story", title: "Der Morgen am See", text: "Wir sind vor Sonnenaufgang aufgestanden, und er wartete schon an der Tür mit zwei Angeln und einem Brot, das wir teilten. Danach gingen wir langsam hinunter zum Wasser.", authorId: "newsmember002", createdAt: at("10:00") },
      { id: "newsvideo0001", kind: "video", authorId: "newsmember001", createdAt: at("10:00") },
      { id: "newsvoice0001", kind: "audio", authorId: "newsmember002", createdAt: at("10:00") },
      // Shared as personal, and hidden: in no one's email.
      { id: "newsphoto0003", kind: "photo", authorId: "newsmember002", createdAt: at("10:00"), calm: "personal" },
      { id: "newsphoto0004", kind: "photo", authorId: "newsmember001", createdAt: at("10:00"), hiddenAt: at("10:00") },
    ]);
    await db.insert(comments).values([
      { id: "newscomment01", memoryId: "newsphoto0001", memberId: "newsmember002", text: "Schön", createdAt: at("11:00") },
      { id: "newscomment02", memoryId: "newsphoto0002", memberId: "newsmember001", text: "Ja", createdAt: at("11:00") },
      { id: "newscomment03", memoryId: "newsphoto0001", memberId: "newsmember002", text: "Nur für mich", personal: true, createdAt: at("11:00") },
      { id: "newscomment04", memoryId: "newsphoto0003", memberId: "newsmember001", text: "Unter einem persönlichen", createdAt: at("11:00") },
    ]);
    await db.insert(hearts).values([
      { memoryId: "newsphoto0001", memberId: "newsowner0001", createdAt: at("12:00") },
      { memoryId: "newsphoto0002", memberId: "newsmember001", createdAt: at("12:00") },
      { memoryId: "newsphoto0003", memberId: "newsmember001", createdAt: at("12:00") },
    ]);
    await db.insert(notes).values([
      { id: "newsnote00001", memberId: "newsmember001", text: "Danke", createdAt: at("13:00") },
      { id: "newsnote00002", memberId: "newsmember002", text: "Nur für mich", personal: true, createdAt: at("13:00") },
    ]);
  });

  it("counts everything new of the shared album, never what was shared as personal or hidden", async () => {
    const news = await whatsNew(db, since, "de");
    expect({ photos: news.photos, videos: news.videos, voices: news.voices, stories: news.stories, comments: news.comments, hearts: news.hearts, wall: news.wall }).toEqual({
      photos: 2,
      videos: 1,
      voices: 1,
      stories: 1,
      comments: 2,
      hearts: 2,
      wall: 1,
    });
    // Lena: a photo, a video and a note; Daniel's personal photo and note are not counted.
    expect(news.authors[0]).toEqual({ name: "Lena", n: 3 });
    expect([...news.authors].sort((a, b) => a.name.localeCompare(b.name))).toEqual([
      { name: "Daniel", n: 2 },
      { name: "Lena", n: 3 },
      { name: "Miriam", n: 1 },
    ]);
  });

  it("from the selection: only what it shows, with the wall's notes the selection page shows too", async () => {
    const news = await whatsNew(db, since, "de", true);
    expect({ photos: news.photos, videos: news.videos, voices: news.voices, stories: news.stories, comments: news.comments, hearts: news.hearts, wall: news.wall }).toEqual({
      photos: 1,
      videos: 0,
      voices: 0,
      // A story the family wrote is in the selection unless someone kept it personal or took it out.
      stories: 1,
      comments: 1,
      hearts: 1,
      wall: 1,
    });
  });

  it("with the selection on, everyone but the admins gets only what it shows, also whoever sees everything on the site", async () => {
    await db.update(settings).set({ calmOn: true }).where(eq(settings.id, 1));
    outbox.length = 0;
    expect(await sendNews(db, { now: at("20:00") })).toEqual({ ok: true, sent: 4 });
    const to = (email: string) => outbox.find((mail) => mail.to === email)!;
    expect(outbox.map((mail) => mail.to)).not.toContain("karl@example.org");
    // Miriam (owner, Hebrew): the whole shared album.
    const miriam = to("miriam@example.org").html;
    expect(to("miriam@example.org").subject).toBe("השבוע נוספו 5 זיכרונות · Ruth");
    // A look at each, with a link straight to it.
    expect(miriam).toContain("<b>Lena</b> · תמונה אחת וסרטון אחד");
    expect(miriam).toContain('href="https://example.org/m/newsphoto0001"');
    expect(miriam).toContain("<b>Der Morgen am See</b>");
    expect(miriam).toContain("„Wir sind vor Sonnenaufgang aufgestanden");
    expect(miriam).toContain('href="https://example.org/m/newsstory0001"');
    expect(miriam).toContain("„Danke”");
    expect(miriam).toContain('href="https://example.org/wall"');
    expect(miriam).toContain("„Schön”");
    expect(miriam).toContain("♥ 2 לבבות חדשים");
    // A small photo only of what is in the selection, at its own address.
    const shots = [...miriam.matchAll(/<img src="https:\/\/example\.org\/p\/w\/([A-Za-z0-9_-]{43})\.jpg"/g)].map((match) => match[1]);
    expect(shots).toHaveLength(1);
    expect(miriam).toContain('height="63"');
    // Daniel sees everything on the site, but the email holds only the selection: it can be passed on.
    const daniel = to("daniel@example.org");
    expect(daniel.subject).toBe("Diese Woche 2 neue Erinnerungen · Ruth");
    expect(daniel.html).not.toContain("Schön");
    expect(daniel.html).not.toContain("newsphoto0001");
    expect(daniel.html).toContain("„Danke“");
    // Lena sees only the selection: one photo, the story, a comment, a heart and the wall's note.
    const lena = to("lena@example.org");
    expect(lena.subject).toBe("Diese Woche 2 neue Erinnerungen · Ruth");
    expect(lena.html).toContain("„Danke“");
    expect(lena.html).toContain("„Ja“");
    expect(lena.html).not.toContain("Schön");
    expect(lena.html).not.toContain("newsphoto0001");
    // Anna never chose a language: English, as the place showed her.
    expect(to("anna@example.org").subject).toBe("This week: 2 new memories · Ruth");
    for (const mail of outbox) {
      expect(mail.html).not.toContain("Nur für mich");
      expect(mail.html).not.toContain("Unter einem persönlichen");
      expect(mail.html).not.toContain("newsphoto0003");
      expect(mail.html).not.toContain("newsphoto0004");
    }
  });

  it("opens an email's small photo only while it is shown, in the selection and not expired", async () => {
    const html = outbox.find((mail) => mail.to === "miriam@example.org")!.html;
    const token = html.match(/\/p\/w\/([A-Za-z0-9_-]{43})\.jpg/)![1];
    expect(await mailPhotoFile(db, token, at("21:00"))).toBe("m/newsphoto0002/thumb.jpg");
    expect(await mailPhotoFile(db, "x".repeat(43), at("21:00"))).toBeNull();
    // Only the hash is kept.
    expect((await db.select({ hash: mailPhotos.tokenHash }).from(mailPhotos)).some((row) => row.hash === token)).toBe(false);
    // After 30 days, no more.
    expect(await mailPhotoFile(db, token, new Date(at("20:00").getTime() + 31 * 86_400_000))).toBeNull();
    // Taken out of the selection, or hidden: no more.
    await db.update(memories).set({ calm: "out" }).where(eq(memories.id, "newsphoto0002"));
    expect(await mailPhotoFile(db, token, at("21:00"))).toBeNull();
    await db.update(memories).set({ calm: "in", hiddenAt: at("21:00") }).where(eq(memories.id, "newsphoto0002"));
    expect(await mailPhotoFile(db, token, at("21:00"))).toBeNull();
  });
});
