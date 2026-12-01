import { describe, expect, it } from "vitest";
import { countryCounts, findTrips, homeCountry, type TripInput } from "@/lib/trips";

let n = 0;
const at = (day: string | null, country: string | null): TripInput => ({ id: `p${String(++n).padStart(3, "0")}`, day, country });

describe("trips away from home", () => {
  it("finds home as the country with the most photos", () => {
    const items = [at("2025-06-01", "DE"), at("2025-06-02", "DE"), at("2025-06-03", "IT"), at("2025-06-04", null)];
    expect(homeCountry(countryCounts(items))).toBe("DE");
    expect(homeCountry(countryCounts([at(null, null)]))).toBeNull();
  });

  it("makes the days abroad one trip, with the photos without a place from those days", () => {
    const items = [
      at("2025-06-12", "DE"),
      at("2025-06-14", "DE"), // the day of travel: Berlin in the morning…
      at("2025-06-14", "IT"), // …Sicily in the evening
      at("2025-06-15", "IT"),
      at("2025-06-15", null), // a screenshot that day
      at("2025-06-18", "IT"), // two days without photos between: still the same trip
      at("2025-06-22", "DE"),
    ];
    const trips = findTrips(items, "DE");
    expect(trips).toHaveLength(1);
    expect(trips[0]).toMatchObject({ from: "2025-06-14", to: "2025-06-18", countries: ["IT"] });
    expect(trips[0].ids).toHaveLength(5);
  });

  it("ends a trip at a day at home, and after a long gap", () => {
    const items = [
      at("2025-01-10", "ES"),
      at("2025-01-11", "ES"),
      at("2025-01-12", "ES"),
      at("2025-01-13", "DE"), // home again
      at("2025-01-14", "ES"),
      at("2025-01-15", "ES"),
      at("2025-01-16", "ES"),
      at("2025-03-01", "ES"), // weeks later: another trip
      at("2025-03-02", "ES"),
      at("2025-03-02", "ES"),
    ];
    const trips = findTrips(items, "DE");
    expect(trips.map((trip) => `${trip.from}–${trip.to}`)).toEqual(["2025-01-10–2025-01-12", "2025-01-14–2025-01-16", "2025-03-01–2025-03-02"]);
  });

  it("needs a few photos, and keeps every country of a trip, the most first", () => {
    expect(findTrips([at("2025-05-01", "FR"), at("2025-05-01", "FR")], "DE")).toEqual([]);
    const trips = findTrips([at("2025-07-01", "ES"), at("2025-07-02", "PT"), at("2025-07-03", "PT"), at("2025-07-03", null)], "DE");
    expect(trips[0].countries).toEqual(["PT", "ES"]);
  });

  it("finds nothing without a home, and leaves photos without a full date out", () => {
    expect(findTrips([at("2025-05-01", "FR"), at("2025-05-02", "FR"), at("2025-05-03", "FR")], null)).toEqual([]);
    const trips = findTrips([at("2025-05", "FR"), at("2025-05-02", "FR"), at("2025-05-03", "FR"), at("2025-05-03", "FR")], "DE");
    expect(trips[0].ids).toHaveLength(3);
  });
});
