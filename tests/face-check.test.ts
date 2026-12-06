import { describe, expect, it } from "vitest";
import { checkRules, type CheckFace } from "@/lib/face-check";
import { AUTO_AFTER, FACES_TO_LEARN, PATTERN_LENGTH } from "@/lib/faces";

/** A pattern of length 1 a little off the direction `base` (towards `k`). */
const near = (base: number, k: number, d = 0.05) => {
  const out = new Array<number>(PATTERN_LENGTH).fill(0);
  out[base] = 1 - d;
  out[k] = Math.sqrt(1 - (1 - d) ** 2);
  return out;
};

describe("checking the rules on the faces named by hand", () => {
  // Anna on 12 photos, Daniel on 4, Karl on one only, and one of Daniel's faces wrongly named Anna.
  const anna: CheckFace[] = Array.from({ length: AUTO_AFTER + 2 }, (_, i) => ({ memoryId: `a${i}`, personId: "anna", pattern: near(0, 10 + i), score: 0.9, at: i }));
  const daniel: CheckFace[] = Array.from({ length: FACES_TO_LEARN + 1 }, (_, i) => ({ memoryId: `d${i}`, personId: "daniel", pattern: near(1, 40 + i), score: 0.9, at: i }));
  const karl: CheckFace[] = [{ memoryId: "k0", personId: "karl", pattern: near(2, 60), score: 0.9, at: 0 }];
  const wrong: CheckFace = { memoryId: "w0", personId: "anna", pattern: near(1, 70), score: 0.9, at: 99 };

  it("takes each face as if its photo were added now, with only the faces named on other photos", () => {
    const result = checkRules([...anna, ...daniel, ...karl]);
    // Karl is on one photo only: left out. Anna's are filled in, Daniel's asked about (too few for more).
    expect(result.faces).toBe(anna.length + daniel.length);
    expect(result).toMatchObject({ sureRight: anna.length, sureWrong: 0, askRight: daniel.length, askWrong: 0 });
    expect(result.people.map((person) => person.personId)).toEqual(["anna", "daniel"]);
  });

  it("counts a face named wrongly by hand as a wrong answer", () => {
    const result = checkRules([...anna, ...daniel, wrong]);
    const of = result.people.find((person) => person.personId === "anna")!;
    // The face named Anna looks like Daniel: the site asks about Daniel there.
    expect(of.askWrong).toBe(1);
    expect(of.sureRight).toBe(anna.length);
  });

  it("goes by the latest faces of each person only", () => {
    // With only the latest 2 to go by, nobody has enough for anything.
    const result = checkRules([...anna, ...daniel], 2);
    expect(result.sureRight + result.askRight + result.sureWrong + result.askWrong).toBe(0);
  });
});
