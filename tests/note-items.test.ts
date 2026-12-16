import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { noteItems } from "@/lib/time";
import { longerThan } from "@/lib/time-item";
import { isNoteId, pageHref, peekHref } from "@/lib/side-peek";

const both = "רות היקרה, אני החברה של לנה ומודה לך מכל הלב על כל השנים.\nLiebe Ruth, ich bin Lenas Freundin und danke dir von ganzem Herzen für all die Jahre.";
const note = (id: string, text: string) => ({ id, text, createdAt: new Date("2026-12-06T10:00:00Z"), memberId: "member001", memberName: "Lena", memberFace: null, personal: false, editedAt: null, editedBy: null });

describe("the notes on the timeline", () => {
  it("stand on the day they were written, in the reader's language, with their place on the wall", () => {
    const [he] = noteItems([note("note0001", both)], "he", {}, (id) => `#note-${id}`);
    expect(he).toMatchObject({ kind: "note", year: 2026, month: 12, day: 6, precision: "day", href: "#note-note0001", author: { name: "Lena" }, createdAt: "2026-12-06T10:00:00.000Z" });
    expect(he.text).toMatch(/^רות היקרה/);
    expect(noteItems([note("note0001", both)], "de", {}, (id) => id)[0].text).toMatch(/^Liebe Ruth/);
    // English isn't among its languages: the kept translation, else the words as written.
    expect(noteItems([note("note0001", both)], "en", { "note:note0001": "Dear Ruth" }, (id) => id)[0].text).toBe("Dear Ruth");
  });
});

describe("opening a note or a story", () => {
  it("opens a note on its own page and a memory on its page, both in the panel's narrow form", () => {
    expect(isNoteId("note-note0001")).toBe(true);
    expect(isNoteId("story0001")).toBe(false);
    expect(pageHref("note-note0001")).toBe("/notes/note0001");
    expect(pageHref("story0001")).toBe("/m/story0001");
    expect(peekHref("note-note0001")).toBe("/notes/note0001?peek=1");
    expect(peekHref("story0001")).toBe("/m/story0001?peek=1");
  });

  it("fades the last lines of a card only when the words go on beyond it", () => {
    expect(longerThan("A short note.", 6)).toBe(false);
    expect(longerThan("x".repeat(46 * 6), 6)).toBe(false);
    expect(longerThan("x".repeat(46 * 6 + 1), 6)).toBe(true);
    // Each line break starts a new line, even a short one.
    expect(longerThan("one\ntwo\nthree\nfour\nfive\nsix", 6)).toBe(false);
    expect(longerThan("one\ntwo\nthree\nfour\nfive\nsix\nseven", 6)).toBe(true);
  });
});
