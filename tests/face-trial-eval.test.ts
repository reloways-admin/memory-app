import { describe, expect, it } from "vitest";
import { compare, nearestOthers, pairUp, sureShare, type NamedFace, type TrialFaceRow } from "@/lib/face-trial-eval";

const box = (x: number) => ({ x, y: 0.1, w: 0.1, h: 0.1 });

/** A pattern near one of a few directions (one per person), a little off by `noise`. */
function pattern(length: number, person: number, noise: number, seed: number): number[] {
  const out = Array.from({ length }, (_, i) => (i % 4 === person ? 1 : 0) + Math.sin(seed * 13.7 + i) * noise);
  const size = Math.sqrt(out.reduce((sum, n) => sum + n * n, 0));
  return out.map((n) => n / size);
}

describe("pairing the two models' faces", () => {
  it("pairs each named face with the trial face at the same spot", () => {
    const named: NamedFace[] = [
      { memoryId: "p1", personId: "a", box: box(0.1), pattern: [], score: 1 },
      { memoryId: "p1", personId: "b", box: box(0.5), pattern: [], score: 1 },
    ];
    const trials: TrialFaceRow[] = [
      { memoryId: "p1", box: box(0.52), score: 0.9, pattern: new Float32Array() },
      { memoryId: "p1", box: box(0.11), score: 0.9, pattern: new Float32Array() },
      { memoryId: "p2", box: box(0.1), score: 0.9, pattern: new Float32Array() },
    ];
    const pairs = pairUp(named, trials);
    expect(pairs).toHaveLength(2);
    expect(pairs.find((pair) => pair.named.personId === "a")?.trial.box.x).toBe(0.11);
    expect(pairs.find((pair) => pair.named.personId === "b")?.trial.box.x).toBe(0.52);
  });

  it("leaves a named face unpaired when the trial found nothing there", () => {
    expect(pairUp([{ memoryId: "p1", personId: "a", box: box(0.1), pattern: [], score: 1 }], [{ memoryId: "p1", box: box(0.8), score: 0.9, pattern: new Float32Array() }])).toEqual([]);
  });
});

describe("nearest face on another photo", () => {
  const items = [
    { personId: "a", memoryId: "p1", pattern: [0, 0] },
    { personId: "a", memoryId: "p2", pattern: [0.1, 0] },
    { personId: "b", memoryId: "p1", pattern: [5, 5] },
    { personId: "b", memoryId: "p3", pattern: [5.2, 5] },
    { personId: "c", memoryId: "p4", pattern: [0.05, 0] },
  ];
  const euclid = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  it("skips people on one photo only, and never counts the same photo", () => {
    const nearest = nearestOthers(items, euclid);
    // c is on one photo only; a on p1 must look past b on p1.
    expect(nearest.map((item) => item.index)).toEqual([0, 1, 2, 3]);
    expect(nearest[2].right).toBe(true);
  });

  it("counts a wrong nearest as wrong", () => {
    const nearest = nearestOthers(items, euclid);
    // a on p1: c (0.05) is nearer than a on p2 (0.1).
    expect(nearest[0].right).toBe(false);
    expect(nearest[1].right).toBe(false);
  });
});

describe("how many could be named without asking", () => {
  it("stops before the first mistakes push it below the bar", () => {
    const nearest = [
      ...Array.from({ length: 99 }, (_, i) => ({ distance: i / 100, right: true })),
      { distance: 0.995, right: false },
      { distance: 1.2, right: true },
    ];
    expect(sureShare(nearest, 0.99).share).toBeCloseTo(100 / 101);
    expect(sureShare(nearest, 1).share).toBeCloseTo(99 / 101);
    expect(sureShare(nearest, 1).within).toBeCloseTo(0.98);
  });

  it("gives nothing when even the nearest is wrong", () => {
    expect(sureShare([{ distance: 0.1, right: false }], 0.99)).toEqual({ share: 0, within: 0 });
  });
});

describe("both models on the same faces", () => {
  it("finds the clearer model better", () => {
    const named: NamedFace[] = [];
    const trials: TrialFaceRow[] = [];
    for (let photo = 0; photo < 12; photo++) {
      for (let person = 0; person < 3; person++) {
        const memoryId = `p${photo}`;
        // The old patterns are muddled; the new ones are clear.
        named.push({ memoryId, personId: `person${person}`, box: box(person * 0.3), pattern: pattern(128, person, 0.9, photo * 3 + person), score: 1 });
        trials.push({ memoryId, box: box(person * 0.3 + 0.01), score: 0.95, pattern: Float32Array.from(pattern(512, person, 0.05, photo * 3 + person)) });
      }
    }
    const result = compare(named, trials);
    expect(result.paired).toBe(36);
    expect(result.trial.asked).toBe(36);
    expect(result.trial.right).toBe(1);
    expect(result.trial.right).toBeGreaterThanOrEqual(result.old.right);
    expect(result.onlyOld).toBe(0);
    expect(result.people).toHaveLength(3);
  });
});
