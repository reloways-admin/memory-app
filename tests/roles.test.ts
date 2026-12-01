import { describe, expect, it } from "vitest";
import { placeOf, roleIn } from "@/lib/roles";
import { MESSAGES } from "@/lib/i18n/messages";

describe("where someone stands in the tree", () => {
  it("knows the chosen roles in all three languages", () => {
    expect(placeOf("Mutter")).toBe("parents");
    expect(placeOf("אמא")).toBe("parents");
    expect(placeOf("Grandson")).toBe("grandchildren");
    expect(placeOf("בן זוג לשעבר")).toBe("exPartners");
    expect(placeOf("Lebenspartner")).toBe("partners");
    expect(placeOf("  sister ")).toBe("siblings");
    expect(placeOf("Schwester, Patentante")).toBe("siblings");
  });

  it("places every role the picker offers, in every language", () => {
    for (const lang of ["en", "de", "he"] as const) {
      for (const group of MESSAGES[lang].card.groups) {
        for (const option of group.options) expect([lang, option, placeOf(option)]).not.toContain("other");
      }
    }
  });

  it("guesses nothing from words nobody chose: they stay among more people", () => {
    expect(placeOf("Freundin aus Haifa")).toBe("other");
    expect(placeOf("חבר מהעבודה של אבא")).toBe("other");
    expect(placeOf("ex colleague")).toBe("other");
    expect(placeOf("")).toBe("other");
    expect(placeOf(null)).toBe("other");
    // A Hebrew "and" splits only between words, never inside one (אחותו של אבא is an aunt, not a sister).
    expect(placeOf("אחותו של אבא")).toBe("other");
    expect(placeOf("סבא וסבתא")).toBe("grandparents");
  });

  it("shows a chosen role in every language, by its gender", () => {
    expect(roleIn("Partner", "he", "de")).toBe("בן זוג");
    expect(roleIn("Partnerin", "he")).toBe("בת זוג");
    expect(roleIn("בת זוג", "de")).toBe("Partnerin");
    expect(roleIn("אחות", "de")).toBe("Schwester");
    expect(roleIn("  mutter ", "en")).toBe("Mother");
    // English says "Partner" of anyone: in a place whose language is English, both are shown.
    expect(roleIn("Partner", "he", "en")).toBe("בת זוג / בן זוג");
    expect(roleIn("עבדנו יחד", "de")).toBe("Kollegin / Kollege");
    // Words someone wrote themselves, and a role a language has no word for, stay as written.
    expect(roleIn("Freundin aus Haifa", "he")).toBeNull();
    expect(roleIn("Godchild", "he")).toBeNull();
    expect(roleIn(null, "he")).toBeNull();
  });

  it("knows every role the picker offers, and gives each back in its own language", () => {
    for (const lang of ["en", "de", "he"] as const) {
      for (const group of MESSAGES[lang].card.groups) {
        for (const option of group.options) {
          expect([lang, option, roleIn(option, lang, lang)]).toEqual([lang, option, option]);
          for (const other of ["en", "de", "he"] as const) {
            if (other === "he" && /godchild|patenkind/i.test(option)) continue;
            expect([option, other, roleIn(option, other, lang)]).not.toContain(null);
          }
        }
      }
    }
  });
});
