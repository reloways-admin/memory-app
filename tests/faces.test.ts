import { describe, expect, it } from "vitest";
import { AUTO_AFTER, distance, faceCrop, nearestFaces, PATTERN_LENGTH, SAME_FACE, SURE_FACE, SURE_VOTES, sureFaces, validBox, validPattern, votesNeeded, frameInCrop, clearFace, MIN_FACE_SCORE } from "@/lib/faces";

const pattern = (value: number, at = -1, other = value) => Array.from({ length: PATTERN_LENGTH }, (_, i) => (i === at ? other : value));

describe("face patterns", () => {
  it("accepts 128 small numbers and nothing else", () => {
    expect(validPattern(pattern(0.1))).toBe(true);
    expect(validPattern(pattern(0.1).slice(1))).toBe(false);
    expect(validPattern([...pattern(0.1).slice(1), Number.NaN])).toBe(false);
    expect(validPattern([...pattern(0.1).slice(1), 5])).toBe(false);
    expect(validPattern("0.1")).toBe(false);
  });

  it("accepts a box that lies on the photo", () => {
    expect(validBox({ x: 0.1, y: 0.2, w: 0.3, h: 0.4 })).toBe(true);
    expect(validBox({ x: 0.8, y: 0.2, w: 0.3, h: 0.4 })).toBe(false);
    expect(validBox({ x: 0.1, y: 0.2, w: 0, h: 0.4 })).toBe(false);
    expect(validBox({ x: -0.1, y: 0.2, w: 0.3, h: 0.4 })).toBe(false);
    expect(validBox(null)).toBe(false);
  });

  it("measures how far apart two patterns are", () => {
    expect(distance(pattern(0.1), pattern(0.1))).toBe(0);
    expect(distance(pattern(0, 0, 0.3), pattern(0))).toBeCloseTo(0.3);
  });
});

describe("suggesting faces for someone", () => {
  const named = [pattern(0, 0, 0), pattern(0, 1, 0.1)];
  const faces = [
    { id: "far", pattern: pattern(0, 2, 0.9) },
    { id: "near", pattern: pattern(0, 0, 0.1) },
    { id: "nearest", pattern: pattern(0, 1, 0.12) },
    { id: "edge", pattern: pattern(0, 3, SAME_FACE) },
  ];

  it("offers the nearest first, each measured to the nearest named face, and none too far", () => {
    expect(nearestFaces(named, faces, 10).map((face) => face.id)).toEqual(["nearest", "near", "edge"]);
  });

  it("keeps to the limit, and offers nothing before anyone was named", () => {
    expect(nearestFaces(named, faces, 1).map((face) => face.id)).toEqual(["nearest"]);
    expect(nearestFaces([], faces, 10)).toEqual([]);
  });
});

describe("showing just the face", () => {
  it("centres a square on the face, kept inside the photo", () => {
    const middle = faceCrop({ x: 0.45, y: 0.45, w: 0.1, h: 0.1 }, 1000, 1000);
    expect(middle.size).toBeCloseTo(100 / 0.22);
    expect(middle.x).toBeCloseTo(50);
    expect(middle.y).toBeCloseTo(50);
    const corner = faceCrop({ x: 0, y: 0, w: 0.1, h: 0.1 }, 1000, 1000);
    expect(corner.x).toBe(0);
    expect(corner.y).toBe(0);
  });

  it("never asks for more than the photo has", () => {
    const big = faceCrop({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, 800, 600);
    expect(big.size).toBeCloseTo(100 * (800 / 600));
    expect(big.y).toBe(50);
  });
});

describe("marking the sure faces without asking", () => {
  // Ten faces named by hand, each a little apart (index i moved by 0.1).
  const own = Array.from({ length: AUTO_AFTER }, (_, i) => pattern(0, i, 0.1));
  const open = [
    { id: "sure", memoryId: "m1", pattern: pattern(0, 20, 0.2) },
    { id: "loose", memoryId: "m2", pattern: pattern(0, 20, SURE_FACE + 0.05) },
    { id: "twin-near", memoryId: "m3", pattern: pattern(0, 21, 0.15) },
    { id: "twin-far", memoryId: "m3", pattern: pattern(0, 21, 0.3) },
    { id: "theirs-already", memoryId: "m4", pattern: pattern(0, 22, 0.1) },
    { id: "someone-else", memoryId: "m5", pattern: pattern(0, 23, 0.3) },
  ];
  const others = [pattern(0, 23, 0.32)];

  it("marks only faces near several of theirs, one a photo, none where they are already, none nearer someone else", () => {
    expect(sureFaces(own, others, open, new Set(["m4"])).map((face) => face.id)).toEqual(["twin-near", "sure"]);
  });

  it("marks nothing before enough faces were named by hand", () => {
    expect(sureFaces(own.slice(0, AUTO_AFTER - 1), [], open, new Set())).toEqual([]);
  });

  it("needs several of theirs near, not one", () => {
    const one = [pattern(0.5), ...Array.from({ length: AUTO_AFTER - 1 }, () => pattern(-0.5))];
    expect(sureFaces(one, [], [{ id: "x", memoryId: "m", pattern: pattern(0.5) }], new Set())).toEqual([]);
    expect(SURE_VOTES).toBeGreaterThan(1);
  });
});

describe("how many faces named by hand must be near", () => {
  it("grows with the faces named by hand: a tenth of them, at least three", () => {
    expect(votesNeeded(10)).toBe(3);
    expect(votesNeeded(40)).toBe(4);
    expect(votesNeeded(198)).toBe(20);
  });

  it("a few wrong yeses among many don't make someone else's face sure", () => {
    // 40 named by hand: 3 of them (wrongly) another face X, the rest far from X.
    const x = pattern(0.5);
    const own = [...Array.from({ length: 3 }, (_, i) => pattern(0.5, i, 0.55)), ...Array.from({ length: 37 }, () => pattern(-0.5))];
    expect(sureFaces(own, [], [{ id: "x", memoryId: "m", pattern: x }], new Set())).toEqual([]);
    // With a fourth near, a tenth of 40, it is.
    const more = [pattern(0.5, 5, 0.55), ...own.slice(0, 39)];
    expect(sureFaces(more, [], [{ id: "x", memoryId: "m", pattern: x }], new Set()).map((face) => face.id)).toEqual(["x"]);
  });
});

describe("the frame on the face a question is about", () => {
  it("lies where the face is inside its square", () => {
    // A wide photo, a face left of the middle: the frame sits in the middle of its own square.
    const box = { x: 0.3, y: 0.4, w: 0.1, h: 0.15 };
    const crop = faceCrop(box, 2000, 1000);
    const frame = frameInCrop(box, 2000, 1000, crop);
    expect(frame.left + frame.width / 2).toBeCloseTo(50, 0);
    expect(frame.top + frame.height / 2).toBeCloseTo(50, 0);
    expect(frame.width).toBeGreaterThan(30);
    expect(frame.width).toBeLessThan(60);
  });

  it("follows the face to the edge when the square can't be centred on it", () => {
    const box = { x: 0, y: 0, w: 0.1, h: 0.2 };
    const frame = frameInCrop(box, 1000, 1000, faceCrop(box, 1000, 1000));
    expect(frame.left).toBeCloseTo(0, 5);
    expect(frame.top).toBeCloseTo(0, 5);
  });
});

describe("asking only about faces that are likely theirs", () => {
  it("leaves out a face nearer to someone else's named faces", () => {
    const named = [pattern(0)];
    const faces = [
      { id: "theirs", pattern: pattern(0, 0, 0.2) },
      { id: "someone-else", pattern: pattern(0, 1, 0.3) },
    ];
    const others = [pattern(0, 1, 0.35)];
    expect(nearestFaces(named, faces, 10).map((face) => face.id)).toEqual(["theirs", "someone-else"]);
    expect(nearestFaces(named, faces, 10, SAME_FACE, others).map((face) => face.id)).toEqual(["theirs"]);
  });

  it("asks only about clear faces, not what the finder was unsure of", () => {
    expect(clearFace(0.98)).toBe(true);
    expect(clearFace(MIN_FACE_SCORE)).toBe(true);
    expect(clearFace(0.55)).toBe(false);
    expect(clearFace(null)).toBe(true);
  });
});
