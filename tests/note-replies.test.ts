import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { members, noteCommentHearts, noteComments, noteHearts, notes } from "@/lib/db/schema";
import { noteThreads, seesNote } from "@/lib/note-replies";
import { readableRefs, sourceTexts } from "@/lib/translate";
import { activityFor, noteWords, unseenActivity } from "@/lib/activity";

/**
 * Hearts and replies under the notes on the wall (lib/note-replies.ts, components/NoteReplies.tsx):
 * who sees them, what each note gets, how they are translated, and the admins' "Updates".
 */
const at = (minute: number) => new Date(Date.UTC(2026, 11, 8, 10, minute));
const ADMIN = "nradmin001";
const LENA = "nrlena0001";
const KARL = "nrkarl0001";
const ANNA = "nranna0001";

let db: Db;
beforeAll(async () => {
  db = await openLocalDb();
  await db.insert(members).values([
    { id: ADMIN, name: "Ruth", role: "owner" },
    { id: LENA, name: "Lena", role: "member" },
    { id: KARL, name: "Karl", role: "member" },
    { id: ANNA, name: "Anna", role: "member" },
  ]);
  await db.insert(notes).values([
    { id: "nrnote0001", memberId: LENA, text: "Ich erinnere mich an unser erstes Treffen, als wäre es gestern gewesen.", createdAt: at(0) },
    { id: "nrnote0002", memberId: LENA, text: "Nur für mich.", personal: true, createdAt: at(1) },
    { id: "nrnote0003", memberId: KARL, text: "Noch niemand hat hier geantwortet.", createdAt: at(2) },
  ]);
  await db.insert(noteHearts).values([
    { noteId: "nrnote0001", memberId: KARL, createdAt: at(10) },
    { noteId: "nrnote0001", memberId: ADMIN, createdAt: at(11) },
  ]);
  await db.insert(noteComments).values([
    { id: "nrreply002", noteId: "nrnote0001", memberId: ADMIN, text: "Danke, Lena.", createdAt: at(13) },
    { id: "nrreply001", noteId: "nrnote0001", memberId: KARL, text: "Ich auch.", createdAt: at(12) },
    { id: "nrreply003", noteId: "nrnote0002", memberId: ADMIN, text: "Gelesen.", createdAt: at(14) },
  ]);
  await db.insert(noteCommentHearts).values({ commentId: "nrreply001", memberId: LENA, createdAt: at(15) });
});

describe("who sees a note, and so its hearts and replies", () => {
  it("a note for everyone: everyone", () => {
    expect(seesNote({ id: KARL, closed: true }, { personal: false, memberId: LENA })).toBe(true);
  });

  it("a personal note: its writer, and whoever sees more than the selection", () => {
    expect(seesNote({ id: LENA, closed: true }, { personal: true, memberId: LENA })).toBe(true);
    expect(seesNote({ id: KARL, closed: true }, { personal: true, memberId: LENA })).toBe(false);
    expect(seesNote({ id: KARL, closed: false }, { personal: true, memberId: LENA })).toBe(true);
  });
});

describe("each note's hearts and replies", () => {
  it("names who left a heart, in the order they came, and the replies oldest first", async () => {
    const threads = await noteThreads(db, ["nrnote0001", "nrnote0002", "nrnote0003"]);
    const first = threads.get("nrnote0001")!;
    expect(first.hearts).toEqual([
      { id: KARL, name: "Karl" },
      { id: ADMIN, name: "Ruth" },
    ]);
    expect(first.replies.map((reply) => [reply.id, reply.memberName, reply.text])).toEqual([
      ["nrreply001", "Karl", "Ich auch."],
      ["nrreply002", "Ruth", "Danke, Lena."],
    ]);
    expect(first.replies[0].hearts).toEqual([{ id: LENA, name: "Lena" }]);
    expect(first.replies[1].hearts).toEqual([]);
    expect(first.replies[0].createdAt).toBe(at(12).toISOString());
    expect(first.replies[0].editedAt).toBeNull();
    expect(threads.get("nrnote0002")!.replies.map((reply) => reply.id)).toEqual(["nrreply003"]);
    // A note nobody answered yet has nothing kept for it.
    expect(threads.has("nrnote0003")).toBe(false);
    expect(await noteThreads(db, [])).toEqual(new Map());
  });

  it("go with their note", async () => {
    await db.insert(notes).values({ id: "nrnote0009", memberId: LENA, text: "Bald weg.", createdAt: at(3) });
    await db.insert(noteHearts).values({ noteId: "nrnote0009", memberId: KARL });
    await db.insert(noteComments).values({ id: "nrreply009", noteId: "nrnote0009", memberId: KARL, text: "Schön." });
    await db.insert(noteCommentHearts).values({ commentId: "nrreply009", memberId: LENA });
    await db.delete(notes).where(eq(notes.id, "nrnote0009"));
    expect(await db.select().from(noteComments).where(eq(noteComments.noteId, "nrnote0009"))).toEqual([]);
    expect(await db.select().from(noteHearts).where(eq(noteHearts.noteId, "nrnote0009"))).toEqual([]);
    expect(await db.select().from(noteCommentHearts).where(eq(noteCommentHearts.commentId, "nrreply009"))).toEqual([]);
  });
});

describe("a reply in every language", () => {
  it("is read where its note is read", async () => {
    const refs = [
      { kind: "note.comment" as const, id: "nrreply001" },
      { kind: "note.comment" as const, id: "nrreply003" },
    ];
    // Under a personal note: not for someone who sees only the selection, unless the note is theirs.
    expect(await readableRefs(db, refs, KARL, { id: KARL, admin: false, closed: true })).toEqual([refs[0]]);
    expect(await readableRefs(db, refs, LENA, { id: LENA, admin: false, closed: true })).toEqual(refs);
    expect(await readableRefs(db, refs, KARL, { id: KARL, admin: false, closed: false })).toEqual(refs);
  });

  it("is translated from its own words", async () => {
    const texts = await sourceTexts(db, [{ kind: "note.comment", id: "nrreply002" }]);
    expect(texts.get("note.comment:nrreply002")).toBe("Danke, Lena.");
  });
});

describe("in the admins' Updates", () => {
  it("shows replies and hearts on notes, with the note's first words", async () => {
    const { news } = await activityFor(db, { id: LENA, name: "Lena" }, false, new Date(Date.UTC(2026, 11, 8, 12, 0)));
    const lines = news.filter((entry) => entry.kind.startsWith("note") && entry.kind !== "note");
    const words = noteWords("Ich erinnere mich an unser erstes Treffen, als wäre es gestern gewesen.");
    expect(words).toBe("Ich erinnere mich an unser erstes…");
    expect(noteWords("Kurz.")).toBe("Kurz.");
    expect(noteWords("Einwortohneleerzeichendasvielzulangistundweitergeht")).toBe("Einwortohneleerzeichendasvielzulangistun…");
    expect(lines.map((entry) => [entry.kind, entry.who?.name, entry.title, entry.href])).toEqual([
      ["noteComment", "Ruth", "Nur für mich.", "/wall#note-nrnote0002"],
      ["noteComment", "Ruth", words, "/wall#note-nrnote0001"],
      ["noteComment", "Karl", words, "/wall#note-nrnote0001"],
      ["noteHeart", "Ruth", words, "/wall#note-nrnote0001"],
      ["noteHeart", "Karl", words, "/wall#note-nrnote0001"],
    ]);
    // Lena's own heart on a reply is hers: not news to her.
    expect(lines.some((entry) => entry.kind === "noteCommentHeart")).toBe(false);
    const forKarl = await activityFor(db, { id: KARL, name: "Karl" }, false, new Date(Date.UTC(2026, 11, 8, 12, 0)));
    expect(forKarl.news.filter((entry) => entry.kind === "noteCommentHeart").map((entry) => [entry.who?.name, entry.title])).toEqual([["Lena", words]]);
  });

  it("hearts from one person on one day are one line", async () => {
    await db.insert(noteHearts).values({ noteId: "nrnote0003", memberId: ANNA, createdAt: at(20) });
    await db.insert(noteHearts).values({ noteId: "nrnote0001", memberId: ANNA, createdAt: at(21) });
    const { news } = await activityFor(db, { id: LENA, name: "Lena" }, false, new Date(Date.UTC(2026, 11, 8, 12, 0)));
    const anna = news.filter((entry) => entry.kind === "noteHeart" && entry.who?.name === "Anna");
    expect(anna.map((entry) => [entry.count, entry.title, entry.href])).toEqual([[2, null, "/wall"]]);
    await db.delete(noteHearts).where(eq(noteHearts.memberId, ANNA));
  });

  it("count on the bell", async () => {
    // For Lena since 10:00: Karl's and Ruth's hearts and replies (2 + 3), not her own heart on a reply.
    expect(await unseenActivity(db, { id: LENA }, at(5), new Date(Date.UTC(2026, 11, 8, 12, 0)))).toBe(5);
  });
});
