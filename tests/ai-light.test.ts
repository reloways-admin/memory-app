import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The everyday, many-at-once AI work runs on the lighter model at half the price (chosen 2026-12-07):
 * translations, names in each language, and the words for each photo. The rest keeps the main model.
 */
const source = readFileSync(path.join(process.cwd(), "lib/ai/index.ts"), "utf8");
const light = (kind: string) => new RegExp(`generate\\(db, "${kind}", \\{ light: true,`).test(source);

describe("which AI work runs on the lighter model", () => {
  it("translations and the words for photos", () => {
    for (const kind of ["translate", "names", "import_sort", "photo_suggestions"]) expect(light(kind), kind).toBe(true);
  });
  it("not the rest", () => {
    for (const kind of ["event_names", "show_ideas", "chat_photos", "date_guess", "calm"]) expect(light(kind), kind).toBe(false);
  });
  it("the lighter model is Sonnet unless set otherwise", () => {
    const claude = readFileSync(path.join(process.cwd(), "lib/ai/claude.ts"), "utf8");
    expect(claude).toContain('CLAUDE_LIGHT_DEFAULT = "claude-sonnet-5-5"');
    expect(claude).toContain("input.light ? claudeLightModel() : claudeModel()");
  });
});
