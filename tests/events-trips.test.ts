import { describe, expect, it } from "vitest";
import { findEvents, keptTitle } from "@/lib/events";
import type { TimeItem } from "@/lib/time-item";

let n = 0;
const item = (day: string, country: string | null): TimeItem =>
  ({
    id: `m${String(++n).padStart(3, "0")}`,
    precision: "day",
    year: Number(day.slice(0, 4)),
    month: Number(day.slice(5, 7)),
    day: Number(day.slice(8, 10)),
    takenAt: `${day}T12:00:00.000Z`,
    place: null,
    author: null,
    country,
  }) as unknown as TimeItem;

// Home: Berlin, many days. Away: four days in Sicily.
const home = ["2025-06-08", "2025-06-09", "2025-06-10", "2025-06-11", "2025-06-12", "2025-06-13"].flatMap((day) => [item(day, "DE"), item(day, "DE")]);
const away = [item("2025-06-14", "IT"), item("2025-06-15", "IT"), item("2025-06-17", "IT")];

describe("trips on the timeline", () => {
  it("makes the days away one group of their own, apart from the days at home around them", () => {
    const events = findEvents([...home, ...away]);
    const trip = events.find((event) => event.countries.length);
    expect(trip).toMatchObject({ from: "2025-06-14", to: "2025-06-17", countries: ["IT"] });
    expect(trip?.ids).toHaveLength(3);
    const atHome = events.find((event) => !event.countries.length);
    expect(atHome).toMatchObject({ from: "2025-06-08", to: "2025-06-13" });
  });

  it("groups those days by date only once a member said it isn't a trip", () => {
    const titles = { "2025-06-14": { title: "", names: {}, kind: "not_trip" } };
    const events = findEvents([...home, ...away], titles);
    expect(events.some((event) => event.countries.length)).toBe(false);
    // By date only: the day without photos (the 16th) ends the group.
    expect(events[0]).toMatchObject({ from: "2025-06-08", to: "2025-06-15" });
    // The mark is not a name: the group is still unnamed.
    expect(keptTitle(events[0], titles)).toBeNull();
  });
});
