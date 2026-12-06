import { beforeAll, describe, expect, it } from "vitest";
import { openLocalDb, type Db } from "@/lib/db/client";
import { members, notes, people } from "@/lib/db/schema";
import { faceUrl } from "@/lib/face";
import { viewerFace } from "@/lib/member-face";
import { listNotes } from "@/lib/wall";

let db: Db;

beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(people).values([
    { id: "perlena001", name: "Lena", portrait: "m/perlena001/portrait-1.jpg" },
    { id: "perkarl001", name: "Karl", portrait: "m/perkarl001/portrait-1.jpg" },
  ]);
  await db.insert(members).values([
    { id: "memlena001", name: "Lena", role: "member", personId: "perlena001" },
    { id: "memkarl001", name: "Karl", role: "member", personId: "perkarl001", photo: "m/memkarl001/me.jpg" },
    { id: "memanna001", name: "Anna", role: "member" },
  ]);
  await db.insert(notes).values([
    { id: "note00001", memberId: "memlena001", text: "Wir vermissen dich." },
    { id: "note00002", memberId: "memkarl001", text: "Jeden Tag." },
    { id: "note00003", memberId: "memanna001", text: "Immer." },
  ]);
});

describe("a member's picture", () => {
  it("is their own photo, else Google's, else the close-up of their card, else none", () => {
    expect(faceUrl({ photo: "m/a/me.jpg", picture: "https://g/x", portrait: "m/a/p.jpg" })).toBe("/media/m/a/me.jpg");
    expect(faceUrl({ photo: null, picture: "https://g/x", portrait: "m/a/p.jpg" })).toBe("https://g/x");
    expect(faceUrl({ photo: null, picture: null, portrait: "m/a/p.jpg" })).toBe("/media/m/a/p.jpg");
    expect(faceUrl({ photo: null, picture: null })).toBeNull();
  });

  it("shows beside their notes and on their own pages", async () => {
    const faces = Object.fromEntries((await listNotes(db)).map((note) => [note.id, note.memberFace]));
    expect(faces).toEqual({ note00001: "/media/m/perlena001/portrait-1.jpg", note00002: "/media/m/memkarl001/me.jpg", note00003: null });
    expect(await viewerFace(db, { id: "memlena001", photo: null, picture: null })).toBe("/media/m/perlena001/portrait-1.jpg");
  });
});
