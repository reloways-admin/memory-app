import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Photos and pictures are kept in a folder of their own here (lib/storage.ts reads MEDIA_DIR when loaded).
vi.hoisted(() => {
  process.env.MEDIA_DIR = `${process.env.TMPDIR ?? "/tmp"}/portrait-test-${process.pid}`;
});

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { faces, memories, memoryPeople, people } from "@/lib/db/schema";
import { choosePortraitPhoto, dropPortraits, portraitBackToSite, refreshPortraits } from "@/lib/portrait";

let db: Db;
const file = (p: string) => path.join(process.env.MEDIA_DIR!, p);

async function photo(id: string, extra: Partial<typeof memories.$inferInsert> = {}) {
  mkdirSync(file(`m/${id}`), { recursive: true });
  writeFileSync(file(`m/${id}/full.jpg`), await sharp({ create: { width: 1000, height: 800, channels: 3, background: "#7a8" } }).jpeg().toBuffer());
  return { id, kind: "photo" as const, text: "", precision: "none" as const, approx: false, fullPath: `m/${id}/full.jpg`, thumbPath: `m/${id}/thumb.jpg`, width: 1000, height: 800, ...extra };
}
// Five points in pixels of a 1000 by 800 photo, as parts of it.
const points = (list: number[]) => list.map((n, i) => n / (i % 2 === 0 ? 1000 : 800));
const straight = points([460, 400, 540, 400, 500, 450, 470, 490, 530, 490]);
const aside = points([460, 400, 540, 400, 518, 450, 470, 490, 530, 490]);
const box = { x: 0.4, y: 0.4, w: 0.2, h: 0.25 };

beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(people).values([
    { id: "personanna", name: "Anna" },
    { id: "persondog1", name: "Bello" },
  ]);
  await db.insert(memories).values([await photo("photo001"), await photo("photo002"), await photo("photo003", { calm: "personal" }), await photo("photo004")]);
  await db.insert(memoryPeople).values(["photo001", "photo002", "photo003", "photo004"].map((memoryId) => ({ memoryId, personId: "personanna" })).concat([{ memoryId: "photo004", personId: "persondog1" }]));
  await db.insert(faces).values([
    { id: "face0001", memoryId: "photo001", box, points: aside, score: 0.95, personId: "personanna" },
    { id: "face0002", memoryId: "photo002", box, points: straight, score: 0.95, personId: "personanna" },
    // The straightest face of all, but on a personal photo: not for everyone's picture.
    { id: "face0003", memoryId: "photo003", box, points: straight, score: 0.99, personId: "personanna" },
  ]);
});

describe("each person's picture", () => {
  it("is cut around their straightest face on a photo everyone may see, and only once", async () => {
    expect(await refreshPortraits(db)).toBe(1);
    const anna = (await db.select().from(people).where(eq(people.id, "personanna")))[0];
    expect(anna).toMatchObject({ portraitFrom: "photo002", portraitFaceId: "face0002", portraitManual: false });
    expect(anna.portrait).toMatch(/^m\/personanna\/portrait-[a-z0-9]+\.jpg$/);
    const made = await sharp(file(anna.portrait!)).metadata();
    expect([made.width, made.height]).toEqual([480, 480]);
    expect(await refreshPortraits(db)).toBe(0);
  });

  it("can be picked by hand, the old picture going, and stays until handed back to the site", async () => {
    const before = (await db.select().from(people).where(eq(people.id, "personanna")))[0].portrait!;
    expect(await choosePortraitPhoto(db, "personanna", "photo001")).toBe(true);
    const anna = (await db.select().from(people).where(eq(people.id, "personanna")))[0];
    expect(anna).toMatchObject({ portraitFrom: "photo001", portraitFaceId: "face0001", portraitManual: true });
    expect(existsSync(file(before))).toBe(false);
    expect(await refreshPortraits(db)).toBe(0);
    await dropPortraits(db, "personanna");
    expect((await db.select().from(people).where(eq(people.id, "personanna")))[0].portrait).toBe(anna.portrait);
    await portraitBackToSite(db, "personanna");
    expect((await db.select().from(people).where(eq(people.id, "personanna")))[0]).toMatchObject({ portraitFaceId: "face0002", portraitManual: false });
  });

  it("is cut from the middle of a photo without a face of theirs (a dog), and goes when the site's picks go", async () => {
    expect(await choosePortraitPhoto(db, "persondog1", "photo004")).toBe(true);
    expect((await db.select().from(people).where(eq(people.id, "persondog1")))[0]).toMatchObject({ portraitFrom: "photo004", portraitFaceId: null, portraitManual: true });
    await dropPortraits(db);
    expect((await db.select().from(people).where(eq(people.id, "personanna")))[0].portrait).toBeNull();
    expect((await db.select().from(people).where(eq(people.id, "persondog1")))[0].portrait).not.toBeNull();
  });
});
