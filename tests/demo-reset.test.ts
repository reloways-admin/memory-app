import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { count, eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { comments, demoState, members, memories, people, sessions, settings, translations } from "@/lib/db/schema";
import { demoReady, resetDemo, resetIfDue } from "@/lib/demo-reset";
import { DEMO_ROLES, isDoorMember, roleOf } from "@/lib/demo";
import { demoAsk, demoYears } from "@/lib/ai/demo";
import { DEMO } from "@/demo/content";

let db: Db;
const env = { DEMO_MODE: process.env.DEMO_MODE, DEMO_PUBLIC: process.env.DEMO_PUBLIC };

beforeAll(async () => {
  process.env.DEMO_MODE = "1";
  process.env.DEMO_PUBLIC = "1";
  db = await openLocalDb();
});
afterAll(() => {
  process.env.DEMO_MODE = env.DEMO_MODE;
  process.env.DEMO_PUBLIC = env.DEMO_PUBLIC;
});

const total = async (table: typeof memories | typeof comments | typeof members | typeof translations) => Number((await db.select({ n: count() }).from(table))[0].n);

describe("the public demo (lib/demo-reset.ts)", () => {
  it("writes itself into an empty place, with its words in three languages", async () => {
    await demoReady(db, { files: false });
    expect(await total(memories)).toBe(DEMO.memories.length);
    const [place] = await db.select().from(settings);
    expect(place.calmOn).toBe(true);
    expect(place.coverMemoryId).toBe(DEMO.cover);
    expect(place.invitePhoto).toBe("m/demoinvite0001/invite.jpg");
    expect(await total(translations)).toBeGreaterThan(150);
  });

  it("goes back to its first state: a visitor's changes go, the door's members and their devices stay", async () => {
    await db.insert(sessions).values({ id: "visitor-device", memberId: DEMO_ROLES.selection });
    await db.insert(comments).values({ id: "visitorcomment1", memoryId: "demop0000010", memberId: DEMO_ROLES.family, text: "Hallo" });
    await db.insert(members).values({ id: "visitorguest01", name: "Gast", role: "member" });
    await db.update(members).set({ name: "Changed", fullView: false }).where(eq(members.id, DEMO_ROLES.family));
    await db.update(memories).set({ hiddenAt: new Date() }).where(eq(memories.id, "demop0000051"));
    await db.delete(people).where(eq(people.id, "demokarl0001")).catch(() => undefined);

    await resetDemo(db);

    expect(await total(comments)).toBe(DEMO.comments.length);
    expect(await db.select().from(members).where(eq(members.id, "visitorguest01"))).toHaveLength(0);
    const [daniel] = await db.select().from(members).where(eq(members.id, DEMO_ROLES.family));
    expect(daniel.name).toBe("Daniel");
    expect(daniel.fullView).toBe(true);
    expect(await db.select().from(sessions).where(eq(sessions.id, "visitor-device"))).toHaveLength(1);
    const [cover] = await db.select({ hiddenAt: memories.hiddenAt }).from(memories).where(eq(memories.id, "demop0000051"));
    expect(cover.hiddenAt).toBeNull();
    expect(await total(memories)).toBe(DEMO.memories.length);
  });

  it("resets only an hour after the last time, and only once", async () => {
    await db.update(demoState).set({ resetAt: new Date() });
    expect(await resetIfDue(db)).toBe(false);
    await db.update(demoState).set({ resetAt: new Date(Date.now() - 2 * 60 * 60 * 1000) });
    const [first, second] = await Promise.all([resetIfDue(db), resetIfDue(db)]);
    expect([first, second].filter(Boolean)).toHaveLength(1);
  });

  it("the door: three roles, each a member of the demo", () => {
    expect(roleOf(DEMO_ROLES.admin)).toBe("admin");
    expect(roleOf(DEMO_ROLES.selection)).toBe("selection");
    expect(isDoorMember(DEMO_ROLES.family)).toBe(true);
    expect(isDoorMember("demolena0001")).toBe(false);
  });

  it("the AI's prepared answers: memories that share the question's words, a prepared year", () => {
    const corpus = "[aaa111aaa] 1961 | Sylt | Karl | photo | Die erste Reise ans Meer | - | -\n[bbb222bbb] 1975 | Lübeck | - | photo | Heiligabend | - | -";
    const answer = demoAsk("Wann waren sie am Meer?", corpus, "de");
    expect(answer.memoryIds).toEqual(["aaa111aaa"]);
    expect(answer.answer).toContain("Demo");
    expect(demoYears([{ index: 0, id: "demop0000053" }, { index: 1 }], { demop0000053: 1934 }).map((guess) => guess.year)).toEqual([1934, null]);
  });
});
