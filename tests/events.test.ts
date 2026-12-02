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
    audio: null,
    peaks: null,
    duration: null,
    ownVoice: false,
    chat: null,
    transcript: null,
    transcriptTr: null,
    thread: null,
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

  it("a holiday kept by name is one group, however few its photos", () => {
    const items = [photo("x1", "2025-12-23"), photo("x2", "2025-12-24"), photo("x3", "2025-12-25"), photo("x4", "2025-12-26"), photo("x5", "2025-12-27"), photo("x6", "2025-12-28"), photo("x7", "2025-12-29")];
    // Without a name: seven photos on days next to each other are one group.
    expect(findEvents(items).map((event) => [event.from, event.to])).toEqual([["2025-12-23", "2025-12-29"]]);
    const titles = { "2025-12-24": { title: "Weihnachten 2025", names: {}, kind: "holiday", until: "2025-12-26" } };
    const events = findEvents(items, titles);
    expect(events.map((event) => [event.from, event.to, event.ids.length])).toEqual([["2025-12-24", "2025-12-26", 3]]);
    expect(keptTitle(events[0], titles)?.title.title).toBe("Weihnachten 2025");
  });
});

describe("the name a group shows", () => {
  const group = { from: "2024-09-13", to: "2024-09-22" };

  it("shows a name someone chose over one the AI gave, wherever it sits in the days", () => {
    const titles = {
      "2024-09-13": { title: "Stadtbummel", names: {}, source: "ai" },
      "2024-09-18": { title: "Tage in der Wohnung", names: {}, source: "member" },
      "2024-09-22": { title: "Sonnenuntergang", names: {}, source: "ai" },
    };
    expect(keptTitle(group, titles)).toEqual({ day: "2024-09-18", title: titles["2024-09-18"] });
  });

  it("shows the AI's name over an empty one, and the first AI name when there are several", () => {
    const titles = {
      "2024-09-13": { title: "", names: {}, source: "none" },
      "2024-09-15": { title: "Stadtbummel", names: {}, source: "ai" },
      "2024-09-20": { title: "Sonnenuntergang", names: {}, source: "ai" },
    };
    expect(keptTitle(group, titles)?.title.title).toBe("Stadtbummel");
  });

  it("still keeps an empty mark when it is all there is, and skips days marked not a trip", () => {
    expect(keptTitle(group, { "2024-09-14": { title: "", names: {}, source: "none" } })?.title.title).toBe("");
    expect(keptTitle(group, { "2024-09-14": { title: "", names: {}, kind: "not_trip", source: "member" } })).toBeNull();
  });
});

describe("days someone named", () => {
  const week = ["2024-03-01", "2024-03-02", "2024-03-02", "2024-03-03", "2024-03-04", "2024-03-05", "2024-03-06", "2024-03-07", "2024-03-08"].map((date, i) => photo(`d${i}`, date));

  it("start a group of their own, so each name shows, however few its photos", () => {
    const titles = {
      "2024-03-02": { title: "Schnitzel-Tag", names: {}, source: "member" },
      "2024-03-05": { title: "Dune im Kino", names: {}, source: "member" },
      "2024-03-08": { title: "Besuch bei Paule", names: {}, source: "member" },
    };
    const events = findEvents(week, titles);
    expect(events.map((event) => [event.from, event.to])).toEqual([
      ["2024-03-02", "2024-03-04"],
      ["2024-03-05", "2024-03-07"],
      ["2024-03-08", "2024-03-08"],
    ]);
    expect(events.map((event) => keptTitle(event, titles)?.title.title)).toEqual(["Schnitzel-Tag", "Dune im Kino", "Besuch bei Paule"]);
  });

  it("end on their last day when they have one; the days after group by the dates again", () => {
    const titles = { "2024-03-01": { title: "Ein Abend", names: {}, source: "member", until: "2024-03-02" } };
    const events = findEvents(week, titles);
    expect(events.map((event) => [event.from, event.to, event.ids.length])).toEqual([
      ["2024-03-01", "2024-03-02", 3],
      ["2024-03-03", "2024-03-08", 6],
    ]);
  });

  it("leave a name the AI gave as it was: it doesn't split the days", () => {
    const titles = { "2024-03-05": { title: "Frühlingstage", names: {}, source: "ai" } };
    expect(findEvents(week, titles).map((event) => [event.from, event.to])).toEqual([["2024-03-01", "2024-03-08"]]);
  });
});
