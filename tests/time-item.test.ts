import { describe, expect, it } from "vitest";
import { packTimeline, unpackTimeline, type TimeItem } from "@/lib/time-item";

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
    const [packed] = packTimeline([item()]);
    expect(packed).toMatchObject({ id: "abcdefgh1234", kind: "photo", text: "Am See", year: 1979, thumb: "/media/m/abcdefgh1234/thumb.jpg", ratio: 1.5, place: { name: "Lübeck" }, country: "DE" });
    for (const key of ["full", "hearts", "clip", "transcript", "memoryId", "comments", "approx", "title"]) expect(packed).not.toHaveProperty(key);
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
    const [packed] = packTimeline([item({ kind: "chat", thread })]);
    expect(packed.thread).toHaveLength(6);
    expect(packed.threadTotal).toBe(40);
  });
});
