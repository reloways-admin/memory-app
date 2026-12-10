import { describe, expect, it } from "vitest";
import { clock, fillCount, frameAt, frameCount, GROW, growsIn, motionAt, openingLength, openingOf, photoBox, readsRtl, VIDEO, videoParts, wrapLines } from "@/lib/show-video";
import { ownTitle } from "@/lib/show-title";
import { photoScore, spreadOverYears } from "@/lib/show-fill";

const frame = { width: VIDEO.width, height: VIDEO.height };

describe("videoParts", () => {
  it("puts a title card, the slides and a closing card one after another", () => {
    const { parts, total } = videoParts(3, 40);
    expect(parts.map((part) => part.kind)).toEqual(["title", "slide", "slide", "slide", "end"]);
    expect(parts.map((part) => part.start)).toEqual([0, 4, 44, 84, 124]);
    expect(total).toBe(VIDEO.title + 3 * 40 + VIDEO.end);
    expect(frameCount(total)).toBe(total * VIDEO.fps);
  });

  it("makes an hour of 90 slides at 40 seconds", () => {
    const { total } = videoParts(90, 40);
    expect(total).toBe(3600 + VIDEO.title + VIDEO.end);
  });

  it("starts with the first slide when there is no opening card", () => {
    const { parts, total } = videoParts(2, 10, { opening: "none" });
    expect(parts.map((part) => part.kind)).toEqual(["slide", "slide", "end"]);
    expect(parts[0].start).toBe(0);
    expect(total).toBe(20 + VIDEO.end);
  });

  it("gives the title card time to read when it has words of its own", () => {
    const { parts, total } = videoParts(2, 10, { words: true });
    expect(parts[0].length).toBe(VIDEO.opening);
    expect(parts[1].start).toBe(VIDEO.opening);
    expect(total).toBe(VIDEO.opening + 20 + VIDEO.end);
  });

  it("shows the main photo alone as long as every slide", () => {
    const { parts, total } = videoParts(3, 20, { opening: "photo" });
    expect(parts.map((part) => part.length)).toEqual([20, 20, 20, 20, VIDEO.end]);
    expect(parts[1].start).toBe(20);
    expect(total).toBe(4 * 20 + VIDEO.end);
  });

  it("ends with the last slide when the closing card is left out", () => {
    const { parts, total } = videoParts(2, 10, { endCard: false });
    expect(parts.map((part) => part.kind)).toEqual(["title", "slide", "slide"]);
    expect(total).toBe(VIDEO.title + 20);
    expect(frameAt(parts, 1e6).current).toBe(2);
    const bare = videoParts(1, 10, { opening: "none", endCard: false });
    expect(bare.parts.map((part) => part.kind)).toEqual(["slide"]);
    expect(bare.total).toBe(10);
  });
});

describe("openingLength", () => {
  it("gives the photo alone a slide's time and a card time to read", () => {
    expect(openingLength("photo", false, 20)).toBe(20);
    expect(openingLength("photo", false, 6)).toBe(6);
    expect(openingLength("card", false, 20)).toBe(VIDEO.title);
    expect(openingLength("card", true, 20)).toBe(VIDEO.opening);
  });
});

describe("frameAt", () => {
  const { parts } = videoParts(2, 30);
  it("fades each part in over the one before it", () => {
    expect(frameAt(parts, 0)).toEqual({ current: 0, previous: null, fade: 1 });
    expect(frameAt(parts, 4.5)).toEqual({ current: 1, previous: 0, fade: 0.5 });
    expect(frameAt(parts, 5)).toEqual({ current: 1, previous: null, fade: 1 });
    expect(frameAt(parts, 34.25).previous).toBe(1);
    expect(frameAt(parts, 64.5)).toEqual({ current: 3, previous: 2, fade: 0.5 });
  });
  it("stays on the closing card at the very end", () => {
    expect(frameAt(parts, 1e6).current).toBe(parts.length - 1);
  });
});

describe("photoBox", () => {
  const shapes = [
    { width: 2048, height: 1536 },
    { width: 1536, height: 2048 },
    { width: 2048, height: 1152 },
    { width: 2048, height: 900 },
  ];
  it("shows the whole photo in the middle without the zoom", () => {
    for (const photo of shapes) {
      const box = photoBox(photo, frame, null);
      expect(box.x).toBeGreaterThanOrEqual(-1e-6);
      expect(box.y).toBeGreaterThanOrEqual(-1e-6);
      expect(box.x + box.w).toBeLessThanOrEqual(frame.width + 1e-6);
      expect(box.y + box.h).toBeLessThanOrEqual(frame.height + 1e-6);
      expect(box.x).toBeCloseTo((frame.width - box.w) / 2, 6);
      expect(box.y).toBeCloseTo((frame.height - box.h) / 2, 6);
      expect(box.w / box.h).toBeCloseTo(photo.width / photo.height, 6);
    }
  });
  it("grows a photo slowly from the frame's full height, top edge in place, never to a side", () => {
    for (const photo of shapes.slice(0, 3)) {
      let before = 0;
      for (const motion of [0, 0.25, 0.5, 0.75, 1]) {
        const box = photoBox(photo, frame, motion);
        expect(box.y).toBe(0);
        expect(box.h).toBeGreaterThanOrEqual(frame.height - 1e-6);
        expect(box.h).toBeCloseTo(frame.height * (1 + GROW * motion), 6);
        expect(box.x).toBeCloseTo((frame.width - box.w) / 2, 6);
        expect(box.w / box.h).toBeCloseTo(photo.width / photo.height, 6);
        expect(box.h).toBeGreaterThan(before);
        before = box.h;
      }
    }
  });
  it("keeps a photo wider than the frame whole and still", () => {
    const wide = { width: 2048, height: 900 };
    expect(growsIn(wide, frame)).toBe(false);
    for (const motion of [0, 0.5, 1]) expect(photoBox(wide, frame, motion)).toEqual(photoBox(wide, frame, null));
    expect(growsIn({ width: 1536, height: 2048 }, frame)).toBe(true);
    expect(growsIn({ width: 2048, height: 1152 }, frame)).toBe(true);
  });
});

describe("motionAt", () => {
  it("goes from 0 to 1 at an even pace over a part and the fade after it", () => {
    const { parts } = videoParts(1, 30);
    expect(motionAt(parts[1], parts[1].start)).toBe(0);
    expect(motionAt(parts[1], parts[1].start + 31)).toBe(1);
    expect(motionAt(parts[1], parts[1].start + 15.5)).toBeCloseTo(0.5, 6);
    expect(motionAt(parts[1], parts[1].start + 40)).toBe(1);
  });
});

describe("wrapLines", () => {
  const measure = (line: string) => line.length;
  it("breaks words into lines", () => {
    expect(wrapLines("one two three four", 9, 3, measure)).toEqual(["one two", "three", "four"]);
  });
  it("ends with … when something is left out", () => {
    const lines = wrapLines("one two three four five six", 9, 2, measure);
    expect(lines).toHaveLength(2);
    expect(lines[1].endsWith("…")).toBe(true);
  });
  it("keeps a word longer than the line on its own line", () => {
    expect(wrapLines("extraordinary day", 5, 3, measure)).toEqual(["extraordinary", "day"]);
  });
  it("knows Hebrew reads right to left", () => {
    expect(readsRtl("יום הולדת")).toBe(true);
    expect(readsRtl("Birthday 1987")).toBe(false);
  });
});

describe("fillCount", () => {
  it("adds what is missing for the length, never past 500 slides", () => {
    expect(fillCount(60, 40, 10)).toBe(80);
    expect(fillCount(60, 40, 95)).toBe(0);
    expect(fillCount(60, 3, 0)).toBe(500);
    expect(fillCount(30, 30, 498)).toBe(0);
  });
});

describe("spreadOverYears", () => {
  const photo = (id: string, year: number | null, day: string | null, score = 0) => ({ id, year, day, score });
  it("takes one from each year before a second from any", () => {
    const items = [photo("a1", 1990, "d1"), photo("a2", 1990, "d2"), photo("a3", 1990, "d3"), photo("b1", 2000, "d4"), photo("c1", null, null)];
    expect(spreadOverYears(items, 3).map((item) => item.id)).toEqual(["a1", "b1", "c1"]);
    expect(spreadOverYears(items, 10).map((item) => item.id)).toEqual(["a1", "b1", "c1", "a2", "a3"]);
  });
  it("spreads a year over its days, the best photo of a day first", () => {
    const items = [photo("x1", 2001, "may", 1), photo("x2", 2001, "may", 5), photo("x3", 2001, "may", 2), photo("y1", 2001, "june", 3)];
    expect(spreadOverYears(items, 4).map((item) => item.id)).toEqual(["x2", "y1", "x3", "x1"]);
  });
  it("prefers photos with people and words", () => {
    expect(photoScore({ people: [1, 2], title: null, text: "a party", aiNote: "two people" })).toBe(6);
    expect(photoScore({ people: [], title: null, text: " ", aiNote: null })).toBe(0);
  });
});

describe("clock", () => {
  it("shows minutes and seconds, and hours when there are any", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(545)).toBe("9:05");
    expect(clock(3729)).toBe("1:02:09");
    expect(clock(59.6)).toBe("1:00");
  });
});

describe("openingOf", () => {
  it("writes only what was written, and shows the main photo alone when nothing was", () => {
    expect(openingOf({ title: "Ruth", words: null, photo: true })).toBe("card");
    expect(openingOf({ title: null, words: "For Ruth", photo: false })).toBe("card");
    expect(openingOf({ title: null, words: null, photo: true })).toBe("photo");
    expect(openingOf({ title: null, words: null, photo: false })).toBe("none");
  });
});

describe("ownTitle", () => {
  it("keeps a title of its own and drops the name a slideshow gets when made", () => {
    expect(ownTitle("Ruth – ein Leben")).toBe("Ruth – ein Leben");
    expect(ownTitle("מצגת")).toBeNull();
    expect(ownTitle("Eine Präsentation")).toBeNull();
    expect(ownTitle(" A slideshow ")).toBeNull();
    expect(ownTitle("—")).toBeNull();
    expect(ownTitle("1987")).toBe("1987");
  });
});
