import { describe, expect, it } from "vitest";
import { boundedRange, CHUNK, partOf } from "@/lib/byte-range";

describe("parts of a video file", () => {
  it("holds every asked part to one chunk", () => {
    expect(boundedRange("bytes=0-")).toBe(`bytes=0-${CHUNK - 1}`);
    expect(boundedRange("bytes=100-199")).toBe("bytes=100-199");
    expect(boundedRange(`bytes=5-${CHUNK * 3}`)).toBe(`bytes=5-${CHUNK + 4}`);
    expect(boundedRange("bytes=-500")).toBe("bytes=-500");
  });

  it("answers anything else with the whole file", () => {
    expect(boundedRange(null)).toBeNull();
    expect(boundedRange("bytes=0-10,20-30")).toBeNull();
    expect(boundedRange("bytes=-")).toBeNull();
    expect(boundedRange("bytes=50-10")).toBeNull();
  });

  it("finds the bytes in a file of a known size", () => {
    expect(partOf("bytes=0-99", 1000)).toEqual({ start: 0, end: 99 });
    expect(partOf("bytes=900-2000", 1000)).toEqual({ start: 900, end: 999 });
    expect(partOf("bytes=-100", 1000)).toEqual({ start: 900, end: 999 });
    expect(partOf("bytes=1000-", 1000)).toBe("unsatisfiable");
  });
});
