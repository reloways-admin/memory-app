import { describe, expect, it } from "vitest";
import { decadesFrom, parseDate } from "@/lib/dates";

describe("decades to pick a date from", () => {
  it("start at the decade someone was born in and end now", () => {
    expect(decadesFrom("1983-04-02", 2026)).toEqual([1980, 1990, 2000, 2010, 2020]);
    expect(decadesFrom("1990", 2026)[0]).toBe(1990);
  });
  it("start in 1940 without a known birth year", () => {
    expect(decadesFrom(null, 2026)[0]).toBe(1940);
    expect(decadesFrom("unknown", 2026)).toHaveLength(9);
  });
  it("keep a decade as 'around' its middle year", () => {
    expect(parseDate("1985", true)).toMatchObject({ precision: "year", approx: true, year: 1985 });
  });
});
