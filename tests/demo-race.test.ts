import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { count, eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { comments, demoState, memories, settings } from "@/lib/db/schema";
import { demoReady, placeWritten, RESET_GUARD_MS, resetIfDue } from "@/lib/demo-reset";
import { DEMO } from "@/demo/content";

/**
 * Two resets must never run over each other (lib/demo-reset.ts): the place's own row is written
 * last, so while a reset runs the place looks empty, and an empty place only starts a reset of
 * its own when the last one began more than RESET_GUARD_MS ago. (Production's driver has no
 * transactions, so this is how readers never see a place half written.)
 */
let db: Db;
const env = { DEMO_MODE: process.env.DEMO_MODE, DEMO_PUBLIC: process.env.DEMO_PUBLIC };

beforeAll(async () => {
  process.env.DEMO_MODE = "1";
  process.env.DEMO_PUBLIC = "1";
  db = await openLocalDb();
  await demoReady(db, { files: false });
});
afterAll(() => {
  process.env.DEMO_MODE = env.DEMO_MODE;
  process.env.DEMO_PUBLIC = env.DEMO_PUBLIC;
});

const total = async (table: typeof memories | typeof comments) => Number((await db.select({ n: count() }).from(table))[0].n);
const lastClaim = async () => (await db.select({ at: demoState.resetAt }).from(demoState).where(eq(demoState.id, 1)))[0].at.getTime();

describe("the public demo's resets never overlap", () => {
  it("the place's row comes last, with its cover, person and invitation photo", async () => {
    const [place] = await db.select().from(settings);
    expect(place.coverMemoryId).toBe(DEMO.cover);
    expect(place.invitePhoto).toBe("m/demoinvite0001/invite.jpg");
    expect(await total(memories)).toBe(DEMO.memories.length);
  });

  it("an empty place right after a claim: no second reset, only a short wait", async () => {
    await db.update(demoState).set({ resetAt: new Date() });
    const claimed = await lastClaim();
    await db.delete(settings); // as a reset in progress looks
    await demoReady(db, { files: false, waitMs: 300 });
    expect(await db.select().from(settings)).toHaveLength(0);
    expect(await lastClaim()).toBe(claimed);
    expect(await placeWritten(db, 0)).toBe(false);
  });

  it("an empty place long after the last claim: a reset that broke off, so it starts over", async () => {
    await db.update(demoState).set({ resetAt: new Date(Date.now() - RESET_GUARD_MS - 1000) });
    await demoReady(db, { files: false, waitMs: 300 });
    expect(await db.select().from(settings)).toHaveLength(1);
    expect(await total(memories)).toBe(DEMO.memories.length);
  });

  it("a visitor arriving mid-reset waits for it, and the place is whole when it appears", async () => {
    await db.update(demoState).set({ resetAt: new Date(Date.now() - 2 * 60 * 60 * 1000) });
    let finished = false;
    const hourly = resetIfDue(db).finally(() => (finished = true));
    // The second request comes once the first has emptied the place.
    const visitor = (async () => {
      // Query after query (no timer: the test database answers without leaving the microtask queue).
      while (!finished && (await db.select({ id: settings.id }).from(settings)).length);
      const sawEmpty = !finished;
      const claimed = await lastClaim();
      await demoReady(db, { files: false, waitMs: 20_000 });
      return { claimed, sawEmpty };
    })();
    const [didReset, { claimed, sawEmpty }] = await Promise.all([hourly, visitor]);
    expect(didReset).toBe(true);
    expect(sawEmpty).toBe(true);
    // Only the hourly reset claimed a turn: the visitor's request did not start a second one.
    expect(await lastClaim()).toBe(claimed);
    expect(await db.select().from(settings)).toHaveLength(1);
    expect(await total(memories)).toBe(DEMO.memories.length);
    expect(await total(comments)).toBe(DEMO.comments.length);
  });

  it("two hourly resets at once: only one runs", async () => {
    await db.update(demoState).set({ resetAt: new Date(Date.now() - 2 * 60 * 60 * 1000) });
    const done = await Promise.all([resetIfDue(db), resetIfDue(db), demoReady(db, { files: false, waitMs: 20_000 })]);
    expect(done.filter((one) => one === true)).toHaveLength(1);
    expect(await total(memories)).toBe(DEMO.memories.length);
  });
});
