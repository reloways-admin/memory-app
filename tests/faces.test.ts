import { describe, expect, it } from "vitest";
import { distance, faceCrop, nearestFaces, PATTERN_LENGTH, SAME_FACE, validBox, validPattern } from "@/lib/faces";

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
