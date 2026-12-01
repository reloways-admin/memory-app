import { beforeAll, describe, expect, it } from "vitest";
import { openLocalDb, type Db } from "@/lib/db/client";
import { members, slideshowPeople, slideshows } from "@/lib/db/schema";
import { listShows, showAccess } from "@/lib/slideshows";

let db: Db;
const owner = { id: "memowner01", role: "owner" as const };
const admin = { id: "memadmin01", role: "admin" as const };
const friend = { id: "memfriend1", role: "member" as const };
const other = { id: "memother01", role: "member" as const };

beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(members).values([
    { id: owner.id, name: "Owner", role: "owner" },
    { id: admin.id, name: "Admin", role: "admin" },
    { id: friend.id, name: "Friend", role: "member" },
    { id: other.id, name: "Other", role: "member" },
  ]);
  await db.insert(slideshows).values([
    { id: "showprivat1", title: "Being prepared", createdBy: owner.id },
    { id: "showchosen1", title: "With a friend", createdBy: owner.id, visibility: "chosen" },
    { id: "showall0001", title: "For everyone", createdBy: other.id, visibility: "all" },
  ]);
  await db.insert(slideshowPeople).values({ slideshowId: "showchosen1", memberId: friend.id });
});

const titles = async (viewer: { id: string }) => (await listShows(db, viewer)).map((show) => show.title).sort();

describe("who sees a slideshow", () => {
  it("starts private: only its maker sees it, not even an admin", async () => {
    expect(await titles(owner)).toEqual(["Being prepared", "For everyone", "With a friend"]);
    expect(await titles(admin)).toEqual(["For everyone"]);
    expect(await titles(other)).toEqual(["For everyone"]);
  });

  it("with chosen people: they see it and may work on it; others do not", async () => {
    expect(await titles(friend)).toEqual(["For everyone", "With a friend"]);
    const show = { id: "showchosen1", createdBy: owner.id, visibility: "chosen" };
    expect(await showAccess(db, show, friend)).toEqual({ see: true, edit: true, owner: false });
    expect(await showAccess(db, show, other)).toEqual({ see: false, edit: false, owner: false });
    expect(await showAccess(db, show, admin)).toEqual({ see: false, edit: false, owner: false });
  });

  it("for everyone: all see it; its maker and admins change it; only its maker decides who sees it", async () => {
    const show = { id: "showall0001", createdBy: other.id, visibility: "all" };
    expect(await showAccess(db, show, friend)).toEqual({ see: true, edit: false, owner: false });
    expect(await showAccess(db, show, admin)).toEqual({ see: true, edit: true, owner: false });
    expect(await showAccess(db, show, other)).toEqual({ see: true, edit: true, owner: true });
  });
});
