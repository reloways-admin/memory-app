import { describe, expect, it } from "vitest";
import { placeOf } from "@/lib/roles";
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
});
