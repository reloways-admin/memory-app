import { beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { inbox, members, memories, momentInbox, settings } from "@/lib/db/schema";
import { freshIds, mayOpen } from "@/lib/media-access";
import { hiddenFor, threadPhotoIds } from "@/lib/calm-access";
import { threadWithUrls } from "@/lib/page";
import type { Viewer } from "@/lib/auth";

let db: Db;
const viewer = (id: string, role: "owner" | "admin" | "member" = "member"): Viewer => ({ id, name: id, role, lang: "de", picture: null, photo: null });
const ruth = viewer("ruth0001", "owner");
const anna = viewer("anna0001"); // sees only the selection
const lena = viewer("lena0001"); // let see everything
const photo = (id: string) => ({ fullPath: `m/${id}/full.jpg`, thumbPath: `m/${id}/thumb.jpg` });

beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(members).values([
    { id: "ruth0001", name: "Ruth", role: "owner" },
    { id: "anna0001", name: "Anna", role: "member", photo: "m/annaface1/face.jpg" },
    { id: "lena0001", name: "Lena", role: "member", fullView: true },
  ]);
  await db.insert(memories).values([
    { id: "inside01", kind: "photo", text: "", calm: "in", authorId: "ruth0001", ...photo("inside01"), bestPath: "m/inside01/best.jpg" },
    { id: "personal", kind: "photo", text: "", calm: "personal", authorId: "ruth0001", ...photo("personal"), bestPath: "m/personal/best.jpg" },
    { id: "hidden01", kind: "photo", text: "", calm: "in", authorId: "ruth0001", hiddenAt: new Date(), ...photo("hidden01") },
    { id: "keptanna", kind: "photo", text: "", authorId: "ruth0001", hiddenAt: new Date(), onlyFor: ["anna0001"], ...photo("keptanna") },
    { id: "annaown1", kind: "photo", text: "", calm: "personal", authorId: "anna0001", ...photo("annaown1") },
    { id: "coverpic", kind: "photo", text: "", authorId: "ruth0001", ...photo("coverpic") },
    { id: "chatpic1", kind: "photo", text: "", calm: "out", authorId: "ruth0001", ...photo("chatpic1") },
    {
      id: "chatin01",
      kind: "chat",
      text: "",
      calm: "in",
      authorId: "ruth0001",
      thread: [
        { at: null, from: "Lena", own: false, photo: { full: "m/chatpic1/full.jpg", thumb: "m/chatpic1/thumb.jpg", width: 10, height: 10, memoryId: "chatpic1" } },
        { at: null, from: "Lena", own: false, photo: { full: "m/chatin01/p1-full.jpg", thumb: "m/chatin01/p1-thumb.jpg", width: 10, height: 10 } },
      ],
    },
  ]);
  await db.insert(settings).values({ id: 1, name: "Karl", calmOn: true, coverMemoryId: "coverpic", invitePhoto: "m/invitepic1/invite.jpg" });
  await db.insert(inbox).values({ id: "waiting1", ownerId: "lena0001", source: "files", fullPath: "m/waiting1/full.jpg", thumbPath: "m/waiting1/thumb.jpg", bestPath: "m/waiting1/best.jpg", width: 10, height: 10, bytes: 10 });
  // A photo hidden from the family, shown inside a chat moment of the selection; a chat moment waiting in Lena's "To review".
  await db.insert(memories).values([
    { id: "hidinchat", kind: "photo", text: "", authorId: "ruth0001", hiddenAt: new Date(), ...photo("hidinchat") },
    {
      id: "chatin02",
      kind: "chat",
      text: "",
      calm: "in",
      authorId: "ruth0001",
      thread: [{ at: null, from: "Lena", own: false, photo: { full: "m/hidinchat/full.jpg", thumb: "m/hidinchat/thumb.jpg", width: 10, height: 10, memoryId: "hidinchat" } }],
    },
  ]);
  await db.insert(momentInbox).values({
    id: "momwait1",
    ownerId: "lena0001",
    chatApp: "telegram",
    title: "",
    thread: [{ at: null, from: "Lena", own: false, photo: { full: "m/momwait1/p1-full.jpg", thumb: "m/momwait1/p1-thumb.jpg", width: 10, height: 10 } }],
  });
});

describe("who may open a stored file (/media)", () => {
  it("someone who sees only the selection: not the personal area, nor a hidden photo, even with the address", async () => {
    expect(await mayOpen(db, anna, "m/inside01/full.jpg")).toBe(true);
    expect(await mayOpen(db, anna, "m/personal/full.jpg")).toBe(false);
    expect(await mayOpen(db, anna, "m/personal/thumb.jpg")).toBe(false);
    expect(await mayOpen(db, anna, "m/hidden01/full.jpg")).toBe(false);
    expect(await mayOpen(db, anna, "m/waiting1/full.jpg")).toBe(false);
  });

  it("…but their own, what is kept for them, the cover, the invite photo, members' photos, and a chat of the selection", async () => {
    expect(await mayOpen(db, anna, "m/annaown1/full.jpg")).toBe(true);
    expect(await mayOpen(db, anna, "m/keptanna/full.jpg")).toBe(true);
    expect(await mayOpen(db, anna, "m/coverpic/full.jpg")).toBe(true);
    expect(await mayOpen(db, anna, "m/invitepic1/invite.jpg")).toBe(true);
    expect(await mayOpen(db, anna, "m/annaface1/face.jpg")).toBe(true);
    expect(await mayOpen(db, anna, "m/chatin01/p1-thumb.jpg")).toBe(true);
    // A photo outside the selection that a chat of the selection shows.
    expect(await mayOpen(db, anna, "m/chatpic1/full.jpg")).toBe(true);
  });

  it("whoever sees everything: the personal area and their own waiting photos, not a hidden photo or someone else's waiting ones", async () => {
    expect(await mayOpen(db, lena, "m/personal/full.jpg")).toBe(true);
    expect(await mayOpen(db, lena, "m/waiting1/thumb.jpg")).toBe(true);
    expect(await mayOpen(db, lena, "m/hidden01/full.jpg")).toBe(false);
    expect(await mayOpen(db, lena, "m/keptanna/full.jpg")).toBe(false);
    expect(await mayOpen(db, anna, "m/old00001/invite.jpg")).toBe(false);
    expect(await mayOpen(db, anna, "m/nobody01/face.jpg")).toBe(false);
  });

  it("a photo's high-quality copy for downloading opens exactly as the photo does, and only when one was kept", async () => {
    expect(await mayOpen(db, anna, "m/inside01/best.jpg")).toBe(true);
    expect(await mayOpen(db, anna, "m/personal/best.jpg")).toBe(false);
    expect(await mayOpen(db, lena, "m/personal/best.jpg")).toBe(true);
    expect(await mayOpen(db, lena, "m/waiting1/best.jpg")).toBe(true);
    expect(await mayOpen(db, anna, "m/waiting1/best.jpg")).toBe(false);
    // An older photo has no copy: the address leads nowhere.
    expect(await mayOpen(db, anna, "m/coverpic/best.jpg")).toBe(false);
  });

  it("a photo hidden from the family stays hidden inside a chat moment; what waits in To review opens only for its bringer", async () => {
    expect(await mayOpen(db, anna, "m/hidinchat/full.jpg")).toBe(false);
    expect(await mayOpen(db, lena, "m/hidinchat/thumb.jpg")).toBe(false);
    expect(await mayOpen(db, ruth, "m/hidinchat/full.jpg")).toBe(true);
    expect(await mayOpen(db, lena, "m/momwait1/p1-full.jpg")).toBe(true);
    expect(await mayOpen(db, anna, "m/momwait1/p1-full.jpg")).toBe(false);
    expect(await mayOpen(db, lena, "m/nothing1/full.jpg")).toBe(false);
  });

  it("a new upload needs a folder nothing else uses", async () => {
    expect(await freshIds(db, ["brandnew1", "brandnew2"])).toBe(true);
    expect(await freshIds(db, ["brandnew1", "personal"])).toBe(false);
    expect(await freshIds(db, ["waiting1"])).toBe(false);
    expect(await freshIds(db, ["momwait1"])).toBe(false);
    expect(await freshIds(db, ["annaface1"])).toBe(false);
    expect(await freshIds(db, ["invitepic1"])).toBe(false);
  });

  it("an admin opens everything; with the selection off, every member the shown ones", async () => {
    expect(await mayOpen(db, ruth, "m/hidden01/full.jpg")).toBe(true);
    await db.update(settings).set({ calmOn: false }).where(eq(settings.id, 1));
    expect(await mayOpen(db, anna, "m/personal/full.jpg")).toBe(true);
    expect(await mayOpen(db, anna, "m/hidden01/full.jpg")).toBe(false);
    await db.update(settings).set({ calmOn: true }).where(eq(settings.id, 1));
  });

  it("a chat moment shows a hidden photo only to whoever may see it; its message keeps its place", async () => {
    const thread = [
      { at: null, from: "Lena", own: false, text: "Schau mal" },
      { at: null, from: "Lena", own: false, photo: { full: "m/hidinchat/full.jpg", thumb: "m/hidinchat/thumb.jpg", width: 10, height: 10, memoryId: "hidinchat" } },
      { at: null, from: "Lena", own: false, photo: { full: "m/inside01/full.jpg", thumb: "m/inside01/thumb.jpg", width: 10, height: 10, memoryId: "inside01" } },
    ];
    const ids = threadPhotoIds([thread]);
    const forLena = threadWithUrls(thread, await hiddenFor(db, lena, ids))!;
    expect(forLena).toHaveLength(3);
    expect(forLena[1].photo).toBeUndefined();
    expect(forLena[2].photo?.full).toBe("/media/m/inside01/full.jpg");
    expect(threadWithUrls(thread, await hiddenFor(db, ruth, ids))![1].photo?.full).toBe("/media/m/hidinchat/full.jpg");
  });
});
