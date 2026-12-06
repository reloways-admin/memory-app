import { beforeAll, describe, expect, it } from "vitest";
import { openLocalDb, type Db } from "@/lib/db/client";
import { members, notes } from "@/lib/db/schema";
import { listNotes } from "@/lib/wall";

let db: Db;
const at = new Date("2026-12-06T12:00:00Z");

beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(members).values([
    { id: "memlena001", name: "Lena", role: "member" },
    { id: "memadmin01", name: "Daniel", role: "admin" },
  ]);
  await db.insert(notes).values([
    { id: "note00001", memberId: "memlena001", text: "Wir vermissen dich." },
    { id: "note00002", memberId: "memlena001", text: "Jeden Tag, Ruth.", editedAt: at, editedBy: "memlena001" },
    { id: "note00003", memberId: "memlena001", text: "Liebe Ruth.", editedAt: at, editedBy: "memadmin01" },
  ]);
});

describe("a note put right", () => {
  it("says when, and who did it", async () => {
    const rows = Object.fromEntries((await listNotes(db)).map((note) => [note.id, { editedAt: note.editedAt?.toISOString() ?? null, editedBy: note.editedBy, editorName: note.editorName }]));
    expect(rows.note00001).toEqual({ editedAt: null, editedBy: null, editorName: null });
    expect(rows.note00002).toEqual({ editedAt: at.toISOString(), editedBy: "memlena001", editorName: "Lena" });
    expect(rows.note00003).toEqual({ editedAt: at.toISOString(), editedBy: "memadmin01", editorName: "Daniel" });
  });

  it("keeps its writer's name and picture beside the editor's", async () => {
    const note = (await listNotes(db)).find((one) => one.id === "note00003")!;
    expect(note.memberName).toBe("Lena");
    expect(note.memberId).toBe("memlena001");
  });
});
