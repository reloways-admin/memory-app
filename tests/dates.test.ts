import { describe, expect, it } from "vitest";
import { ageIn, dateValue, formatDate, formatDayRange, lifeSpan, parseDate } from "@/lib/dates";

const today = new Date("2026-11-30T12:00:00Z");

describe("parseDate", () => {
  it("reads a day, a month and a year", () => {
    expect(parseDate("2014-03-12", false, today)).toEqual({ precision: "day", approx: false, year: 2014, month: 3, day: 12 });
    expect(parseDate("2014-03", false, today)).toEqual({ precision: "month", approx: false, year: 2014, month: 3, day: null });
    expect(parseDate("2014", false, today)).toEqual({ precision: "year", approx: false, year: 2014, month: null, day: null });
  });
  it("marks a year as around", () => {
    expect(parseDate("~1985", false, today)).toMatchObject({ precision: "year", approx: true, year: 1985 });
    expect(parseDate("1985", true, today)).toMatchObject({ approx: true });
    // "Around" belongs to a year only.
    expect(parseDate("1985-04-02", true, today).approx).toBe(false);
  });
  it("refuses what is not a date", () => {
    for (const bad of ["", "abc", "2014-13", "2014-02-30", "1700", "2027", "14-03-2014"]) {
      expect(parseDate(bad, false, today).precision).toBe("none");
    }
  });
  it("round-trips through the field value", () => {
    for (const value of ["2014-03-12", "2014-03", "2014"]) expect(dateValue(parseDate(value, false, today))).toBe(value);
  });
});

describe("formatDate", () => {
  it("writes each precision in each language", () => {
    expect(formatDate(parseDate("2014-03-12", false, today), "en")).toBe("12 March 2014");
    expect(formatDate(parseDate("2014-03", false, today), "de")).toBe("März 2014");
    expect(formatDate(parseDate("1985", true, today), "he")).toBe("בערך 1985");
    expect(formatDate(parseDate("", false, today), "en")).toBeNull();
  });
});

describe("life", () => {
  it("gives the span and an age", () => {
    expect(lifeSpan("1961-05-03", "2025")).toBe("1961 – 2025");
    expect(ageIn(1990, "1961")).toBe(29);
    expect(ageIn(1950, "1961")).toBeNull();
    expect(lifeSpan(null, null)).toBeNull();
  });
});

describe("a range of days", () => {
  it("has plain spaces only, the same on the server and in the browser", () => {
    for (const lang of ["de", "en", "he"] as const) {
      const text = formatDayRange("2024-01-23", "2024-02-13", lang);
      expect(text).not.toMatch(/[   ]/);
    }
  });
});
