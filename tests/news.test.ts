import { describe, expect, it } from "vitest";
import { dueForNews, newsEmail, newsTotal, type News } from "@/lib/news-mail";

const week: News = { photos: 23, voices: 2, stories: 0, moments: 1, comments: 4, authors: [{ name: "Lena", n: 20 }, { name: "Daniel", n: 6 }], named: ["Sommer auf Sylt · 1992"] };

describe("the weekly email with what's new", () => {
  it("goes out at most once a week", () => {
    const now = new Date("2026-12-06T08:00:00Z");
    expect(dueForNews(null, now)).toBe(true);
    expect(dueForNews(new Date("2026-11-29T08:00:00Z"), now)).toBe(true);
    // A run a little early in the hour still counts as a week.
    expect(dueForNews(new Date("2026-11-29T08:40:00Z"), now)).toBe(true);
    expect(dueForNews(new Date("2026-12-03T08:00:00Z"), now)).toBe(false);
  });

  it("counts the memories, not the comments", () => {
    expect(newsTotal(week)).toBe(26);
  });

  it("says what came in, who added it and the days that got a name, in the reader's language", () => {
    const de = newsEmail("de", "Ruth", week, "https://example.org", "https://example.org/news/off/abc");
    expect(de.subject).toBe("Diese Woche 26 neue Erinnerungen · Ruth");
    expect(de.lines).toEqual(["23 Fotos und Videos", "2 Aufnahmen und Sprachnachrichten", "1 Moment aus einem Chat", "4 neue Kommentare"]);
    expect(de.html).toContain("Hinzugefügt von Lena (20), Daniel (6)");
    expect(de.html).toContain("Sommer auf Sylt · 1992");
    expect(de.html).toContain('href="https://example.org/news/off/abc"');
    const he = newsEmail("he", "רות", { ...week, photos: 1, voices: 0, moments: 0, comments: 0 }, "https://example.org", "https://example.org/off");
    expect(he.subject).toBe("השבוע נוסף זיכרון אחד · רות");
    expect(he.html).toContain('dir="rtl"');
    expect(he.lines).toEqual(["תמונה או סרטון אחד"]);
  });

  it("never lets a name break the email", () => {
    const mail = newsEmail("en", "Ruth", { ...week, authors: [{ name: "<b>Eve</b>", n: 1 }] }, "https://example.org", "https://example.org/off");
    expect(mail.html).toContain("&lt;b&gt;Eve&lt;/b&gt; (1)");
    expect(mail.html).not.toContain("<b>Eve</b>");
  });
});
