import { describe, expect, it } from "vitest";
import { similarGroups, type SimilarInput } from "@/lib/import/similar";

const base = "0f0f0f0f0f0f0f0f";
const near = "0f0f0f0f0f0f0f0e"; // 1 bit away
const other = "f0f0f0f0f0f0f0f0"; // far away
const at = (minutes: number) => Date.UTC(2024, 4, 1, 12, minutes);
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
});
