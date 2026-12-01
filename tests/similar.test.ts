import { describe, expect, it } from "vitest";
import { similarGroups, type SimilarInput } from "@/lib/import/similar";

const base = "0f0f0f0f0f0f0f0f";
const near = "0f0f0f0f0f0f0f0e"; // 1 bit away
const other = "f0f0f0f0f0f0f0f0"; // far away
const at = (minutes: number) => Date.UTC(2024, 4, 1, 12, minutes);
// Pictures unlike each other and unlike the ones above: fingerprints far apart.
const unlike = (i: number) => {
  let x = 0x2545f491 + i * 0x9e3779b9;
  let out = "";
  for (let k = 0; k < 16; k++) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    out += ((x >>> 16) & 15).toString(16);
  }
  return out;
};
const photo = (id: string, phash: string, time: number | null, extra: Partial<SimilarInput> = {}): SimilarInput => ({
  id,
  phash,
  time,
  order: Number(id.replace(/\D/g, "")),
  quality: null,
  bytes: 1000,
  ...extra,
});

describe("near-identical photos", () => {
  it("groups a burst of one moment and suggests the one the AI rated best", () => {
    const places = similarGroups([
      photo("p1", base, at(0), { quality: 3 }),
      photo("p2", near, at(1), { quality: 5 }),
      photo("p3", base, at(2), { quality: 4 }),
      photo("p4", other, at(3)),
    ]);
    expect(places.get("p2")).toEqual({ group: "p2", best: true, size: 3 });
    expect(places.get("p1")).toEqual({ group: "p2", best: false, size: 3 });
    expect(places.get("p3")?.best).toBe(false);
    expect(places.has("p4")).toBe(false);
  });

  it("keeps the same look apart when hours lie between, and never groups videos", () => {
    const places = similarGroups([photo("p1", base, at(0)), photo("p2", base, at(240)), photo("v3", base, at(1), { video: true })]);
    expect(places.size).toBe(0);
  });

  it("without a time, groups only photos side by side in the import, and prefers the bigger file", () => {
    const places = similarGroups([
      photo("p1", base, null, { bytes: 500 }),
      photo("p2", near, null, { bytes: 900 }),
      photo("p9", base, null),
    ]);
    expect(places.get("p2")).toEqual({ group: "p2", best: true, size: 2 });
    expect(places.has("p9")).toBe(false);
  });

  it("comes out the same whatever order the photos arrive in", () => {
    // A big import mixes photos with and without the camera's time, and their place in the import
    // doesn't follow the time: two near-identical photos a minute apart, with photos without a time between.
    const list = [
      photo("p5", base, at(10)),
      photo("p30", near, at(11)),
      ...Array.from({ length: 12 }, (_, i) => photo(`p${10 + i}`, unlike(i), null)),
      photo("p40", other, at(0)),
    ];
    const expected = [...similarGroups(list).entries()].sort();
    expect(expected.length).toBe(2);
    let seed = 7;
    for (let round = 0; round < 40; round++) {
      const shuffled = [...list].sort(() => ((seed = (seed * 9301 + 49297) % 233280) / 233280 < 0.5 ? -1 : 1));
      expect([...similarGroups(shuffled).entries()].sort()).toEqual(expected);
    }
  });

  it("groups photos a minute apart even when photos without a time lie between them in the import", () => {
    const places = similarGroups([
      photo("p1", base, at(0)),
      ...Array.from({ length: 12 }, (_, i) => photo(`p${2 + i}`, unlike(i), null)),
      photo("p20", near, at(1)),
    ]);
    expect(places.get("p1")?.group).toBe(places.get("p20")?.group);
    expect(places.get("p1")?.size).toBe(2);
  });

  it("groups a photo without a time with the one beside it in the import", () => {
    const places = similarGroups([photo("p1", base, at(0)), photo("p2", near, null), photo("p20", base, at(200))]);
    expect(places.get("p1")?.group).toBe(places.get("p2")?.group);
    expect(places.has("p20")).toBe(false);
  });
});
