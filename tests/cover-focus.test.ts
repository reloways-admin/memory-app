import { describe, expect, it } from "vitest";
import { DEFAULT_FOCUS, dragged, focusOf, objectPosition, overflowOf, sameFocus } from "@/lib/cover-focus";

describe("focusOf", () => {
  it("is the top middle when nothing is kept", () => {
    expect(focusOf(null)).toEqual(DEFAULT_FOCUS);
    expect(focusOf({ x: "a", y: 3 })).toEqual(DEFAULT_FOCUS);
    expect(focusOf({ x: Number.NaN, y: 3 })).toEqual(DEFAULT_FOCUS);
  });
  it("keeps a point inside 0–100, to a tenth", () => {
    expect(focusOf({ x: 120, y: -4 })).toEqual({ x: 100, y: 0 });
    expect(focusOf({ x: 33.333, y: 41.26 })).toEqual({ x: 33.3, y: 41.3 });
  });
});

describe("overflowOf", () => {
  it("is what a computer's wide frame leaves above and below a tall photo", () => {
    const over = overflowOf({ w: 1276, h: 1500 }, { w: 1088, h: 684 });
    expect(over.x).toBe(0);
    expect(Math.round(over.y)).toBe(595);
  });
  it("is what a phone's tall frame leaves on the sides", () => {
    const over = overflowOf({ w: 1276, h: 1150 }, { w: 375, h: 520 });
    expect(Math.round(over.x)).toBe(202);
    expect(over.y).toBe(0);
  });
  it("is nothing for an empty box or photo", () => {
    expect(overflowOf({ w: 0, h: 10 }, { w: 10, h: 10 })).toEqual({ x: 0, y: 0 });
  });
});

describe("dragged", () => {
  const over = { x: 0, y: 600 };
  it("shows more of the top when the photo is dragged down", () => {
    expect(dragged({ x: 50, y: 50 }, 0, 120, over)).toEqual({ x: 50, y: 30 });
  });
  it("shows more of the bottom when it is dragged up, and stops at the edges", () => {
    expect(dragged({ x: 50, y: 50 }, 0, -120, over)).toEqual({ x: 50, y: 70 });
    expect(dragged({ x: 50, y: 0 }, 0, 300, over)).toEqual({ x: 50, y: 0 });
    expect(dragged({ x: 50, y: 90 }, 0, -300, over)).toEqual({ x: 50, y: 100 });
  });
  it("does not move a side with nothing left over", () => {
    expect(dragged({ x: 50, y: 10 }, 80, 0, over)).toEqual({ x: 50, y: 10 });
  });
});

describe("objectPosition and sameFocus", () => {
  it("reads as CSS", () => {
    expect(objectPosition({ x: 50, y: 22.5 })).toBe("50% 22.5%");
  });
  it("compares points", () => {
    expect(sameFocus({ x: 1, y: 2 }, { x: 1, y: 2 })).toBe(true);
    expect(sameFocus({ x: 1, y: 2 }, { x: 1, y: 3 })).toBe(false);
  });
});
