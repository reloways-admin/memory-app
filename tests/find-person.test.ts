import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { openLocalDb, type Db } from "@/lib/db/client";
import { memories, memoryPeople, people, peopleNotIn } from "@/lib/db/schema";
import { sameDayCandidates } from "@/lib/find-person";

let db: Db;

const photo = (id: string, day: number | null) => ({
  id,
  kind: "photo" as const,
  text: "",
  precision: "day" as const,
  approx: false,
  year: 2021,
  month: 6,
  day,
  fullPath: `m/${id}/full.jpg`,
  thumbPath: `m/${id}/thumb.jpg`,
});

beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(people).values([{ id: "personanna", name: "Anna" }]);
  // Anna is in a photo on 19 June; the same day has three more photos, one said to be without her. 20 June has one.
  await db.insert(memories).values([photo("ph000001", 19), photo("ph000002", 19), photo("ph000003", 19), photo("ph000004", 19), photo("ph000005", 20), photo("ph000006", null)]);
  await db.insert(memoryPeople).values({ memoryId: "ph000001", personId: "personanna" });
  await db.insert(peopleNotIn).values({ memoryId: "ph000004", personId: "personanna" });
});

describe("adding someone's photos by hand, from the same days", () => {
  it("offers the photos from the days they are already in, without them and not said to be without them", async () => {
    const { total, items } = await sameDayCandidates(db, "personanna");
    expect(total).toBe(2);
    expect(items.map((item) => item.id).sort()).toEqual(["ph000002", "ph000003"]);
    expect(items[0].day).toBe("2021-06-19");
  });

  it("offers nothing for someone in no memory yet", async () => {
    await db.insert(people).values({ id: "personpaul", name: "Daniel" });
    expect(await sameDayCandidates(db, "personpaul")).toEqual({ total: 0, items: [] });
  });
});
