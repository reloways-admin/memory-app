import { describe, expect, it } from "vitest";
import { dayKey, findEvents, keptTitle } from "@/lib/events";
import type { TimeItem } from "@/lib/time-item";

const lena = { id: "memlena001", name: "Lena", face: null };
const nina = { id: "memnina001", name: "Nina", face: null };
const sylt = { name: "Sylt", maps: "https://www.google.com/maps/search/?api=1&query=Sylt", exact: null };

function photo(id: string, date: string, extra: Partial<TimeItem> = {}): TimeItem {
  const [year, month, day] = date.split("-").map(Number);
  return {
    id,
    memoryId: id,
    kind: "photo",
    title: null,
    text: "",
    precision: "day",
    approx: false,
    year,
    month,
    day,
    takenAt: null,
    thumb: null,
    full: null,
    clip: null,
    video: null,
    ratio: 1,
    people: [],
    place: null,
    author: lena,
    hearts: [],
    comments: 0,
    sim: false,
    ...extra,
  };
}

describe("days that belong together", () => {
  it("groups six or more photos on days next to each other, whoever added them", () => {
    const trip = [
      photo("t1", "1992-08-12", { place: sylt }),
      photo("t2", "1992-08-12", { place: sylt, author: nina }),
      photo("t3", "1992-08-13", { place: sylt }),
      photo("t4", "1992-08-14", { author: nina, place: sylt }),
      photo("t5", "1992-08-15", { author: nina }),
      photo("t6", "1992-08-16", { author: nina, place: sylt }),
    ];
    const events = findEvents([photo("before", "1992-07-01"), ...trip, photo("after", "1992-09-20")]);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ key: "1992-08-12", from: "1992-08-12", to: "1992-08-16", place: "Sylt" });
    expect(events[0].ids).toEqual(["t1", "t2", "t3", "t4", "t5", "t6"]);
    // Nina added four, Lena two: the most first.
    expect(events[0].authors.map((author) => author.name)).toEqual(["Nina", "Lena"]);
  });

  it("a day apart still belongs; two days apart, a month, or a year alone does not", () => {
    const gap = ["2001-05-01", "2001-05-01", "2001-05-02", "2001-05-04", "2001-05-05", "2001-05-05"].map((date, i) => photo(`g${i}`, date));
    expect(findEvents(gap)).toHaveLength(0);
    const loose = Array.from({ length: 8 }, (_, i) => photo(`m${i}`, "2001-06-01", { precision: "month", day: null }));
    expect(findEvents(loose)).toHaveLength(0);
    expect(dayKey(photo("x", "2001-06-03"))).toBe("2001-06-03");
  });

  it("no place when the photos don't mostly share one", () => {
    const mixed = Array.from({ length: 6 }, (_, i) => photo(`p${i}`, "2010-01-01", i < 2 ? { place: sylt } : {}));
    expect(findEvents(mixed)[0].place).toBeNull();
  });

  it("a group keeps its name when photos are added on the days around it", () => {
    const titles = { "1992-08-13": { title: "Sommer auf Sylt", names: { he: "קיץ בזילט" } } };
    expect(keptTitle({ from: "1992-08-12", to: "1992-08-16" }, titles)?.title.title).toBe("Sommer auf Sylt");
    expect(keptTitle({ from: "1992-09-01", to: "1992-09-03" }, titles)).toBeNull();
  });
});
