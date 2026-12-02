import { describe, expect, it } from "vitest";
import { decadesBetween, placeInDay, shareOf, windowAround } from "@/lib/up-close";

describe("windowAround", () => {
  it("shows the same number on each side in the middle of a list", () => {
    expect(windowAround(100, 50, 4)).toEqual({ start: 46, end: 55 });
  });

  it("shows more on the other side at either end, so the strip stays full", () => {
    expect(windowAround(100, 0, 4)).toEqual({ start: 0, end: 9 });
    expect(windowAround(100, 1, 4)).toEqual({ start: 0, end: 9 });
    expect(windowAround(100, 99, 4)).toEqual({ start: 91, end: 100 });
  });

  it("shows the whole list when it is short, and nothing for a place outside it", () => {
    expect(windowAround(3, 1, 4)).toEqual({ start: 0, end: 3 });
    expect(windowAround(0, 0, 4)).toEqual({ start: 0, end: 0 });
    expect(windowAround(5, 7, 4)).toEqual({ start: 0, end: 0 });
  });
});

describe("placeInDay", () => {
  const day = (d: number) => ({ year: 1979, month: 7, day: d, precision: "day" });
  const rows = [day(15), day(16), day(16), day(16), { year: 1979, month: 7, day: null, precision: "month" }, day(17)];

  it("counts the memories of the same day and where this one is among them", () => {
    expect(placeInDay(rows, 1)).toEqual({ n: 1, of: 3 });
    expect(placeInDay(rows, 3)).toEqual({ n: 3, of: 3 });
  });

  it("says nothing for a day with one memory, or a memory without a day", () => {
    expect(placeInDay(rows, 0)).toBeNull();
    expect(placeInDay(rows, 4)).toBeNull();
    expect(placeInDay([{ year: null, month: null, day: null, precision: "none" }], 0)).toBeNull();
  });
});

describe("the ruler", () => {
  it("marks the decades between the first and the last year", () => {
    expect(decadesBetween(1938, 2021)).toEqual([1940, 1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020]);
  });

  it("places a year between 0 and 1, never outside", () => {
    expect(shareOf(1979, 1938, 2021)).toBeCloseTo(41 / 83);
    expect(shareOf(1930, 1938, 2021)).toBe(0);
    expect(shareOf(2030, 1938, 2021)).toBe(1);
    expect(shareOf(2000, 2000, 2000)).toBe(0);
  });
});
