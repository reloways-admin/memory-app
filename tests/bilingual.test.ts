import { describe, expect, it } from "vitest";
import { languageBlocks, mainBlock, readerBlock } from "@/lib/bilingual";

const both = [
  "רות היקרה,",
  "אני החברה של לנה, ואני מודה לך מכל הלב על כל השנים.",
  "נוחי בשלום.",
  "Liebe Ruth,",
  "ich bin Lenas Freundin und danke dir von ganzem Herzen für all die Jahre.",
  "Ruhe in Frieden.",
].join("\n");

describe("a text written in two languages", () => {
  it("is split into its two parts, in their order", () => {
    expect(languageBlocks(both)?.map((block) => block.lang)).toEqual(["he", "de"]);
  });
  it("shows each reader their own part, and gives the first part to translate for anyone else", () => {
    expect(readerBlock(both, "he")).toMatch(/^רות היקרה/);
    expect(readerBlock(both, "de")).toMatch(/^Liebe Ruth/);
    expect(readerBlock(both, "en")).toBeNull();
    expect(mainBlock(both)).toBe(readerBlock(both, "he"));
  });
  it("leaves alone a text in one language, a name in other letters, and short lines", () => {
    expect(languageBlocks("Ein Tag mit Ruth und Karl am Meer, sie hat den ganzen Tag gelacht.")).toBeNull();
    expect(languageBlocks("יום עם Ruth\nבים, היא צחקה כל היום וכולם צחקו איתה.")).toBeNull();
    expect(languageBlocks("תודה\nDanke")).toBeNull();
    expect(mainBlock("Ein Tag am Meer.")).toBe("Ein Tag am Meer.");
  });
});
