import { describe, expect, it } from "vitest";
import { calmForShare, calmGroups, calmPick, calmScore, calmWhyIn, inSelection, onlyCalm, seesCalm, seesMemory, whereNow, type CalmPhoto } from "@/lib/calm";
import type { TimeEvent } from "@/lib/events";

const photo = (id: string, year: number, extra: Partial<CalmPhoto> = {}): CalmPhoto => ({
  id,
  year,
  day: `${year}-05-0${id.length % 9}`,
  title: null,
  text: "",
  tags: [],
  people: [],
  hearts: 0,
  comments: 0,
  ...extra,
});

describe("who sees the selection first", () => {
  it("nobody while the place has it off or nothing is in it", () => {
    expect(seesCalm(false, "family", undefined)).toBe(false);
    expect(seesCalm(false, "family", "calm")).toBe(false);
    expect(onlyCalm(false, "family")).toBe(false);
  });
  it("the family always, with nothing else open to them", () => {
    expect(seesCalm(true, "family", undefined)).toBe(true);
    expect(seesCalm(true, "family", "all")).toBe(true);
    expect(onlyCalm(true, "family")).toBe(true);
  });
  it("someone let see everything: the selection first, everything when they choose it", () => {
    expect(seesCalm(true, "full", undefined)).toBe(true);
    expect(seesCalm(true, "full", "all")).toBe(false);
    expect(onlyCalm(true, "full")).toBe(false);
  });
  it("an admin: everything, the selection only when chosen on the device", () => {
    expect(seesCalm(true, "admin", undefined)).toBe(false);
    expect(seesCalm(true, "admin", "calm")).toBe(true);
    expect(onlyCalm(true, "admin")).toBe(false);
  });
});

describe("the AI's candidates", () => {
  it("people, hearts and words count; a screenshot or document counts against", () => {
    const warm = photo("warm00001", 2024, { people: ["Lena", "Karl"], hearts: 2, text: "Am See" });
    const plain = photo("plain0001", 2024);
    const shot = photo("shot00001", 2024, { tags: ["Screenshot"], text: "Nachricht" });
    expect(calmScore(warm)).toBeGreaterThan(calmScore(plain));
    expect(calmScore(shot)).toBeLessThan(calmScore(plain));
  });

  it("an event picks 1 to 6, the rest of a year 1 to 10", () => {
    expect([calmPick(1, true), calmPick(3, true), calmPick(6, true), calmPick(12, true), calmPick(25, true), calmPick(60, true)]).toEqual([1, 2, 3, 4, 5, 6]);
    expect([calmPick(1, false), calmPick(5, false), calmPick(40, false), calmPick(60, false), calmPick(500, false)]).toEqual([1, 2, 5, 8, 10]);
  });

  it("a selfie, the chooser with him, and a trip count more", () => {
    const plain = photo("plain0002", 2024, { text: "Ein Nachmittag" });
    const selfie = photo("selfi0001", 2024, { text: "Ein Nachmittag", look: "Two men taking a selfie, smiling" });
    const together = photo("toget0001", 2024, { text: "Ein Nachmittag", people: ["Lena Weber"] });
    const other = photo("other0002", 2024, { text: "Ein Nachmittag", people: ["Karl"] });
    const trip = photo("tripx0001", 2024, { text: "Urlaub am Strand" });
    expect(calmScore(selfie)).toBeGreaterThan(calmScore(plain));
    expect(calmScore(together, ["Lena"])).toBeGreaterThan(calmScore(other, ["Lena"]));
    expect(calmScore(trip)).toBeGreaterThan(calmScore(plain));
    // A Hebrew plural ending is not the sea.
    expect(calmScore(photo("plain0003", 2024, { text: "חברים וילדים" }))).toBe(calmScore(photo("plain0004", 2024, { text: "משהו אחר" })));
  });

  it("the person remembered, marked in a photo, counts more", () => {
    const withThem = photo("subje0001", 2024, { text: "Ein Nachmittag", people: ["Ruth"] });
    const without = photo("subje0002", 2024, { text: "Ein Nachmittag", people: ["Karl"] });
    expect(calmScore(withThem, [], ["Ruth", "רות"])).toBeGreaterThan(calmScore(without, [], ["Ruth", "רות"]));
    expect(calmScore(withThem)).toBe(calmScore(without));
  });

  it("reads the AI's why in the reader's language, or as written before", () => {
    const why = JSON.stringify({ he: "חיוך על החוף", de: "Ein Lächeln am Strand", en: "A smile on the beach" });
    expect(calmWhyIn(why, "de")).toBe("Ein Lächeln am Strand");
    expect(calmWhyIn(why, "he")).toBe("חיוך על החוף");
    expect(calmWhyIn("Plain words", "en")).toBe("Plain words");
    expect(calmWhyIn(null, "en")).toBe(null);
  });

  it("a year's groups: each event with its own photos, then the rest, best first", () => {
    const photos = [
      photo("trip00001", 2024, { people: ["Lena"] }),
      photo("trip00002", 2024),
      photo("home00001", 2024, { hearts: 3 }),
      photo("home00002", 2024),
      photo("other0001", 2023),
    ];
    const event: TimeEvent = { key: "2024-05-01", from: "2024-05-01", to: "2024-05-03", ids: ["trip00001", "trip00002"], place: null, authors: [], countries: [] };
    const groups = calmGroups(2024, photos, [event], () => "Sommer am See");
    expect(groups.map((group) => group.key)).toEqual(["event:2024-05-01", "year:2024"]);
    expect(groups[0].name).toBe("Sommer am See");
    expect(groups[0].candidates.map((candidate) => candidate.id)).toEqual(["trip00001", "trip00002"]);
    expect(groups[1].candidates.map((candidate) => candidate.id)).toEqual(["home00001", "home00002"]);
    expect(groups[1].candidates.some((candidate) => candidate.id === "other0001")).toBe(false);
  });

  it("a year without photos has no groups", () => {
    expect(calmGroups(1999, [photo("a0000001", 2024)], [], () => null)).toEqual([]);
  });
});

describe("sharing for everyone or personal", () => {
  it("shows chosen memories, and words nobody kept personal", () => {
    expect(inSelection({ calm: "in", kind: "photo" })).toBe(true);
    expect(inSelection({ calm: null, kind: "photo" })).toBe(false);
    expect(inSelection({ calm: "suggested", kind: "photo" })).toBe(false);
    expect(inSelection({ calm: null, kind: "story" })).toBe(true);
    expect(inSelection({ calm: "personal", kind: "story" })).toBe(false);
    expect(inSelection({ calm: "out", kind: "story" })).toBe(false);
  });

  it("puts words and an admin's photos straight in; anyone else's photos wait", () => {
    expect(calmForShare("all", "story", false)).toBe("in");
    expect(calmForShare("all", "photo", true)).toBe("in");
    expect(calmForShare("all", "photo", false)).toBe("suggested");
    expect(calmForShare("all", "audio", false)).toBe("suggested");
    expect(calmForShare("personal", "story", true)).toBe("personal");
    expect(calmForShare("personal", "photo", false)).toBe("personal");
  });

  it("tells where a memory is now", () => {
    expect(whereNow({ calm: "in", kind: "photo", onlyFor: null })).toBe("all");
    expect(whereNow({ calm: null, kind: "story", onlyFor: null })).toBe("all");
    expect(whereNow({ calm: "suggested", kind: "photo", onlyFor: null })).toBe("waiting");
    expect(whereNow({ calm: null, kind: "photo", onlyFor: null })).toBe("personal");
    expect(whereNow({ calm: "personal", kind: "story", onlyFor: [] })).toBe("personal");
    expect(whereNow({ calm: "in", kind: "photo", onlyFor: ["abcdefgh"] })).toBe("only");
  });
});

describe("who may see a memory and its files (seesMemory)", () => {
  const card = (over: Partial<Parameters<typeof seesMemory>[1]> = {}) => ({ authorId: "lena", hiddenAt: null, onlyFor: null, calm: null, kind: "photo", ...over });
  const family = { id: "anna", admin: false, closed: true };
  const member = { id: "anna", admin: false, closed: false };
  const admin = { id: "ruth", admin: true, closed: false };

  it("someone who sees only the selection: only what it shows, their own and what is kept for them", () => {
    expect(seesMemory(family, card())).toBe(false);
    expect(seesMemory(family, card({ calm: "personal" }))).toBe(false);
    expect(seesMemory(family, card({ calm: "in" }))).toBe(true);
    expect(seesMemory(family, card({ kind: "story" }))).toBe(true);
    expect(seesMemory(family, card({ authorId: "anna", calm: "personal" }))).toBe(true);
    expect(seesMemory(family, card({ hiddenAt: new Date(), onlyFor: ["anna"] }))).toBe(true);
  });

  it("a photo hidden from the family: only whoever shared it, whoever it is kept for, and admins", () => {
    const hidden = card({ hiddenAt: new Date(), calm: "in" });
    expect(seesMemory(member, hidden)).toBe(false);
    expect(seesMemory(family, hidden)).toBe(false);
    expect(seesMemory(admin, hidden)).toBe(true);
    expect(seesMemory({ ...member, id: "lena" }, hidden)).toBe(true);
    expect(seesMemory(member, card({ hiddenAt: new Date(), onlyFor: ["miriam"] }))).toBe(false);
  });

  it("whoever may see everything: every shown memory", () => {
    expect(seesMemory(member, card())).toBe(true);
    expect(seesMemory(member, card({ calm: "personal" }))).toBe(true);
  });
});
