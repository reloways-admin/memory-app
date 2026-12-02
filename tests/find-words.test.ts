import { describe, expect, it } from "vitest";
import { animalOf, fit, hasWord, searchWords } from "@/lib/find-words";

const photo = (extra: Partial<{ title: string | null; text: string; aiNote: string | null; tags: string[] }>) => ({ title: null, text: "", aiNote: null, tags: [], ...extra });

describe("finding someone's photos", () => {
  it("knows a dog or a cat from its relation, in any language", () => {
    expect(animalOf("Hund")).toBe("dog");
    expect(animalOf("his dog")).toBe("dog");
    expect(animalOf("הכלבה שלו")).toBe("dog");
    expect(animalOf("Katze")).toBe("cat");
    expect(animalOf("Schwester")).toBeNull();
  });

  it("looks for the names, and for an animal its kind's words; or for what a member typed", () => {
    const bello = { name: "Bello", names: { he: "בלו", de: "Bello" }, relation: "Hund" };
    expect(searchWords(bello).names).toEqual(["Bello", "בלו"]);
    expect(searchWords(bello).words).toContain("hund");
    expect(searchWords(bello).words).toContain("כלבה");
    expect(searchWords({ name: "Karl", relation: "Ehemann" }).words).toEqual([]);
    expect(searchWords(bello, "Strand, Leine").words).toEqual(["Strand", "Leine"]);
  });

  it("finds a word at the start of a word, and in Hebrew after a prefix", () => {
    expect(hasWord("Zwei Hunde am Strand", "hund")).toBe(true);
    expect(hasWord("Rebellion", "bello")).toBe(false);
    expect(hasWord("Bello im Schnee", "Bello")).toBe(true);
    expect(hasWord("הכלבה בים", "כלבה")).toBe(true);
    expect(hasWord("ובכלב", "כלב")).toBe(true);
    expect(hasWord(null, "dog")).toBe(false);
  });

  it("puts the family's words first, then the AI's tags, then its description", () => {
    const names = ["Bello"];
    const words = ["hund", "dog"];
    expect(fit(photo({ text: "Bello am See" }), names, words)).toBe(3);
    expect(fit(photo({ tags: ["Hund", "Wald"] }), names, words)).toBe(2);
    expect(fit(photo({ aiNote: "A man with a dog in the snow" }), names, words)).toBe(1);
    expect(fit(photo({ tags: ["Strand"] }), names, words)).toBe(0);
  });
});
