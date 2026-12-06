import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { noteItems } from "@/lib/time";

const both = "רות היקרה, אני החברה של לנה ומודה לך מכל הלב על כל השנים.\nLiebe Ruth, ich bin Lenas Freundin und danke dir von ganzem Herzen für all die Jahre.";
const note = (id: string, text: string) => ({ id, text, createdAt: new Date("2026-12-06T10:00:00Z"), memberId: "member001", memberName: "Lena", memberFace: null, personal: false, editedAt: null, editedBy: null, editorName: null });

describe("the notes on the timeline", () => {
  it("stand on the day they were written, in the reader's language, and open where the wall shows them", () => {
    const [he] = noteItems([note("note0001", both)], "he", {}, (id) => `#note-${id}`);
    expect(he).toMatchObject({ kind: "note", year: 2026, month: 12, day: 6, precision: "day", href: "#note-note0001", author: { name: "Lena" } });
    expect(he.text).toMatch(/^רות היקרה/);
    expect(noteItems([note("note0001", both)], "de", {}, (id) => id)[0].text).toMatch(/^Liebe Ruth/);
    // English isn't among its languages: the kept translation, else the words as written.
    expect(noteItems([note("note0001", both)], "en", { "note:note0001": "Dear Ruth" }, (id) => id)[0].text).toBe("Dear Ruth");
  });
});
