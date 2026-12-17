import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { accessRequests, comments, hearts, memories, notes, slideshows } from "@/lib/db/schema";
import { addedAt, daysAgo, seedDemo } from "@/lib/demo-seed";
import { DEMO_ROLES } from "@/lib/demo";
import { listShows } from "@/lib/slideshows";
import { unseenActivity } from "@/lib/activity";
import { GET as demoLang } from "@/app/api/demo/lang/route";
import { DEMO } from "@/demo/content";

let db: Db;
const now = new Date("2026-12-17T10:30:00Z");
const DAY = 86_400_000;
const env = { DEMO_MODE: process.env.DEMO_MODE, DEMO_PUBLIC: process.env.DEMO_PUBLIC };

beforeAll(async () => {
  process.env.DEMO_MODE = "1";
  process.env.DEMO_PUBLIC = "1";
  db = await openLocalDb();
  await seedDemo(db, now);
});
afterAll(() => {
  process.env.DEMO_MODE = env.DEMO_MODE;
  process.env.DEMO_PUBLIC = env.DEMO_PUBLIC;
});

describe("the demo's slideshow", () => {
  it("is seen from every door, not only by the admin who made it", async () => {
    const [show] = await db.select({ visibility: slideshows.visibility }).from(slideshows).where(eq(slideshows.id, DEMO.slideshow.id));
    expect(show.visibility).toBe("all");
    for (const member of Object.values(DEMO_ROLES)) {
      expect((await listShows(db, { id: member })).map((row) => row.id)).toContain(DEMO.slideshow.id);
    }
  });
});

describe("the demo's times (written in the past, not today)", () => {
  it("an evening some days back, and never later than an hour ago", () => {
    expect(daysAgo(now, 3).toISOString()).toBe("2026-12-14T18:00:00.000Z");
    expect(daysAgo(now, 0).getTime()).toBe(now.getTime() - 3_600_000);
    expect(addedAt(now, 0, 68).getTime()).toBe(daysAgo(now, DEMO.added.from).getTime());
    expect(addedAt(now, 67, 68).getTime()).toBe(daysAgo(now, DEMO.added.to, 18).getTime());
  });

  it("memories were added over months, in their order, the last more than a week ago", async () => {
    const rows = await db.select({ id: memories.id, at: memories.createdAt }).from(memories);
    const at = new Map(rows.map((row) => [row.id, row.at.getTime()]));
    const order = DEMO.memories.map((item) => at.get(item.id)!);
    expect(order.every((time, i) => i === 0 || time >= order[i - 1])).toBe(true);
    expect(Math.min(...order)).toBeLessThan(now.getTime() - 100 * DAY);
    expect(Math.max(...order)).toBeLessThan(now.getTime() - 7 * DAY);
  });

  it("comments and hearts come after their memory; notes and the suggestion in the past", async () => {
    const added = new Map((await db.select({ id: memories.id, at: memories.createdAt }).from(memories)).map((row) => [row.id, row.at.getTime()]));
    for (const row of await db.select({ memoryId: comments.memoryId, at: comments.createdAt }).from(comments)) expect(row.at.getTime()).toBeGreaterThan(added.get(row.memoryId)!);
    for (const row of await db.select({ memoryId: hearts.memoryId, at: hearts.createdAt }).from(hearts)) expect(row.at.getTime()).toBeGreaterThan(added.get(row.memoryId)!);
    for (const row of await db.select({ at: notes.createdAt }).from(notes)) expect(row.at.getTime()).toBeLessThan(now.getTime());
    const [request] = await db.select({ at: accessRequests.createdAt }).from(accessRequests);
    expect(request.at.getTime()).toBeLessThan(now.getTime() - 3 * DAY);
  });

  it("the admin's bell starts small: only this week's comment, note and suggestion", async () => {
    expect(await unseenActivity(db, { id: DEMO_ROLES.admin }, null, now)).toBe(3);
  });
});

describe("the language from the product's page (app/api/demo/lang)", () => {
  it("keeps the language on this device and goes on to the door", () => {
    const response = demoLang(new NextRequest("http://demo.test/api/demo/lang?to=he"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://demo.test/demo");
    expect(response.cookies.get("memory_lang")?.value).toBe("he");
  });

  it("an unknown language changes nothing; outside the demo there is no such page", () => {
    expect(demoLang(new NextRequest("http://demo.test/api/demo/lang?to=fr")).cookies.get("memory_lang")).toBeUndefined();
    process.env.DEMO_MODE = "";
    try {
      expect(demoLang(new NextRequest("http://demo.test/api/demo/lang?to=he")).status).toBe(404);
    } finally {
      process.env.DEMO_MODE = "1";
    }
  });
});
