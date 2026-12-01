import { describe, expect, it } from "vitest";
import { decide } from "@/lib/import/decide";

const plain = { flag: null, care: null, held: false, checked: true, group: null, best: false };

describe("decide", () => {
  it("never decides for a photo the AI hasn't looked at yet", () => {
    expect(decide({ ...plain, checked: false }, null, true)).toBeNull();
  });
  it("leaves the photos to see first to the person", () => {
    expect(decide({ ...plain, care: "illness" }, null, true)).toBeNull();
    expect(decide({ ...plain, care: "illness" }, true, true)).toBe(true);
    expect(decide({ ...plain, care: "illness" }, false, true)).toBe(false);
  });
  it("leaves a photo set aside to the person alone", () => {
    expect(decide({ ...plain, held: true }, null, true)).toBeNull();
    expect(decide({ ...plain, held: true, flag: "screenshot" }, null, true)).toBeNull();
    expect(decide({ ...plain, held: true }, true, true)).toBe(true);
    expect(decide({ ...plain, held: true }, false, true)).toBe(false);
  });
  it("lets the person's own choice win, looked at or not", () => {
    expect(decide({ ...plain, checked: false }, false, true)).toBe(false);
    expect(decide({ ...plain, flag: "screenshot" }, true, true)).toBe(true);
  });
  it("leaves out what the AI marked and the near-copies, keeps the rest", () => {
    expect(decide(plain, null, true)).toBe(true);
    expect(decide({ ...plain, flag: "screenshot" }, null, true)).toBe(false);
    expect(decide({ ...plain, group: "g", best: false }, null, true)).toBe(false);
    expect(decide({ ...plain, group: "g", best: true }, null, true)).toBe(true);
  });
  it("without an AI, keeps ordinary photos at once", () => {
    expect(decide({ ...plain, checked: false }, null, false)).toBe(true);
  });
});
