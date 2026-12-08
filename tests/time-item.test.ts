import { describe, expect, it } from "vitest";
import { byTime, packTimeline, splitTimeline, unpackTimeline, type TimeItem } from "@/lib/time-item";

const item = (more: Partial<TimeItem> = {}): TimeItem => ({
  id: "abcdefgh1234",
  memoryId: "abcdefgh1234",
  kind: "photo",
  title: null,
  text: "Am See",
  precision: "day",
  approx: false,
  year: 1979,
  month: 7,
  day: 16,
  takenAt: "1979-07-16T10:00:00.000Z",
  thumb: "/media/m/abcdefgh1234/thumb.jpg",
  full: "/media/m/abcdefgh1234/full.jpg",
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
  ratio: 1.5,
  people: [{ id: "p1", name: "Daniel" }],
  place: { name: "Lübeck", maps: "https://maps.example/very/long/link", exact: "Am Hafen 1" },
  country: "DE",
  author: { id: "m1", name: "Lena", face: null },
  hearts: [{ id: "m2", name: "Anna" }],
  comments: 0,
  sim: false,
  ...more,
});

describe("the timeline sent light", () => {
  it("keeps what the small pictures show and leaves out the rest and every empty value", () => {
    const {
      items: [packed],
    } = packTimeline([item()]);
    expect(packed).toMatchObject({ id: "abcdefgh1234", kind: "photo", text: "Am See", year: 1979, thumb: 1, ratio: 1.5, place: { name: "Lübeck" }, country: "DE" });
    for (const key of ["full", "hearts", "clip", "transcript", "memoryId", "comments", "approx", "title", "author", "people"]) expect(packed).not.toHaveProperty(key);
    expect(packed.place).toEqual({ name: "Lübeck" });
  });

  it("comes back in full shape, with what was left out empty", () => {
    const [back] = unpackTimeline(packTimeline([item()]));
    expect(back).toMatchObject({ memoryId: "abcdefgh1234", title: null, approx: false, comments: 0, hearts: [], people: [{ id: "p1", name: "Daniel" }], author: { id: "m1", name: "Lena", face: null } });
    expect(back.full).toBe(back.thumb);
    expect(back.place?.name).toBe("Lübeck");
  });

  it("sends a chat's first messages and how many there are", () => {
    const thread = Array.from({ length: 40 }, (_, i) => ({ at: null, from: i % 2 ? "Daniel" : "Ruth", own: i % 2 === 0, text: `Nachricht ${i}` }));
    const {
      items: [packed],
    } = packTimeline([item({ kind: "chat", thread })]);
    expect(packed.thread).toHaveLength(6);
    expect(packed.threadTotal).toBe(40);
  });

  it("sends who added it and who is in it once, by their place in two lists", () => {
    const many = [item({ id: "aaaaaaaaaaa1", memoryId: "aaaaaaaaaaa1" }), item({ id: "aaaaaaaaaaa2", memoryId: "aaaaaaaaaaa2", people: [{ id: "p2", name: "Ruth" }, { id: "p1", name: "Daniel" }] })];
    const packed = packTimeline(many);
    expect(packed.who).toEqual([{ id: "m1", name: "Lena", face: null }]);
    expect(packed.people).toEqual([
      { id: "p1", name: "Daniel" },
      { id: "p2", name: "Ruth" },
    ]);
    expect(packed.items.map((one) => [one.a, one.p])).toEqual([
      [0, [0]],
      [0, [1, 0]],
    ]);
    const back = unpackTimeline(packed);
    expect(back.map((one) => one.people.map((person) => person.name))).toEqual([["Daniel"], ["Ruth", "Daniel"]]);
    expect(back[1].author).toEqual({ id: "m1", name: "Lena", face: null });
  });

  it("gives back the same picture, time, precision and shape it was sent", () => {
    const odd = item({ thumb: "/media/other/abcdefgh1234.webp", takenAt: "1979-07-16T10:00:00.123Z", precision: "none", ratio: 0.7496871088861077 });
    const [back] = unpackTimeline(packTimeline([odd]));
    expect(back.thumb).toBe("/media/other/abcdefgh1234.webp");
    expect(back.takenAt).toBe("1979-07-16T10:00:00.123Z");
    expect(back.precision).toBe("none");
    expect(back.ratio).toBe(0.7497);
    const [usual] = unpackTimeline(packTimeline([item()]));
    expect(usual.thumb).toBe("/media/m/abcdefgh1234/thumb.jpg");
    expect(usual.takenAt).toBe("1979-07-16T10:00:00.000Z");
    expect(usual.precision).toBe("day");
    expect(packTimeline([odd]).items[0]).not.toHaveProperty("precision");
  });
});

describe("the timeline in two parts", () => {
  const at = (id: string, year: number | null, month = 1) => item({ id, memoryId: id, year, month, day: 1, takenAt: null });

  it("sends a short timeline whole, in time order", () => {
    const { first, rest } = splitTimeline([at("b", 1990), at("a", 1980)], 10);
    expect(first.map((one) => one.id)).toEqual(["a", "b"]);
    expect(rest).toEqual([]);
  });

  it("puts the earliest years first, never splitting a year, and the undated last", () => {
    const items = [at("u1", null), at("y3", 2003), at("y1a", 2001, 1), at("y1b", 2001, 5), at("y2a", 2002), at("y2b", 2002, 3), at("y2c", 2002, 9)];
    const { first, rest } = splitTimeline(items, 3);
    expect(first.map((one) => one.id)).toEqual(["y1a", "y1b", "y2a", "y2b", "y2c"]);
    expect(rest.map((one) => one.id)).toEqual(["y3", "u1"]);
    expect([...first, ...rest]).toEqual([...items].sort(byTime));
  });
});
