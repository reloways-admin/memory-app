import { describe, expect, it } from "vitest";
import { byTime, clueLine, findPlace, knownLine, placeKey } from "@/lib/import/places";

const clue = {
  id: "a1",
  when: "2025-06-16 09:27",
  lat: 37.851421,
  lng: 15.285923,
  reprint: false,
  video: false,
  seen: null,
  looks: "Two people on a terrace above the sea.",
  words: "",
  chat: null,
};

describe("placeKey and findPlace", () => {
  it("ignores case, accents and spaces", () => {
    expect(placeKey("  Lübeck ")).toBe(placeKey("lubeck"));
  });
  it("finds a known place by its name or by its name in another language", () => {
    const known = [
      { id: "p1", name: "Berlin", names: { he: "ברלין", en: "Berlin" } },
      { id: "p2", name: "Taormina", names: {} },
    ];
    expect(findPlace("berlin", known)?.id).toBe("p1");
    expect(findPlace("ברלין", known)?.id).toBe("p1");
    expect(findPlace("Catania", known)).toBeNull();
    expect(findPlace("   ", known)).toBeNull();
  });
});

describe("clueLine", () => {
  it("gives the AI the time, the location and what is seen", () => {
    expect(clueLine({ ...clue, seen: "Mount Etna" })).toBe(
      "[a1] 2025-06-16 09:27 | location 37.85142,15.28592 | seen in it: Mount Etna | looks like: Two people on a terrace above the sea.",
    );
  });
  it("never gives a photo of a photo its camera location", () => {
    const line = clueLine({ ...clue, reprint: true });
    expect(line).not.toContain("37.85");
    expect(line).toContain("photo of a printed photo");
  });
  it("says when there is no location and keeps long words short", () => {
    const line = clueLine({ ...clue, lat: null, lng: null, when: null, words: "x".repeat(400), video: true });
    expect(line).toContain("no date | no location | video");
    expect(line.length).toBeLessThan(400);
  });
});

describe("knownLine and byTime", () => {
  it("writes a known place with its other names and point", () => {
    expect(knownLine({ name: "Berlin", names: { he: "ברלין", en: "Berlin" }, lat: 52.52, lng: 13.405 })).toBe("- Berlin / ברלין (52.520,13.405)");
  });
  it("puts photos in the order they were taken, undated last", () => {
    const list = [{ when: null }, { when: "2025-01-02 10:00" }, { when: "2024-12-31 23:00" }];
    expect(byTime(list).map((item) => item.when)).toEqual(["2024-12-31 23:00", "2025-01-02 10:00", null]);
  });
});
