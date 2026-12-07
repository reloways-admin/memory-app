import { beforeAll, describe, expect, it } from "vitest";
import { openLocalDb, type Db } from "@/lib/db/client";
import { commentHearts, comments, members, memories } from "@/lib/db/schema";
import { memoryComments } from "@/lib/memories";
import { pickResponders } from "@/lib/time-item";

/**
 * Hearts on comments (components/Comments.tsx) show with names, and a memory's card on the
 * timeline shows the faces of who answered it (components/TimeCanvas.tsx): never a number.
 */
describe("who answered a memory, on its card", () => {
  const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 12, minute));

  it("is each person once, the newest first, at most three", () => {
    const answers = [
      { id: "a", name: "Ruth", face: null, at: at(1) },
      { id: "b", name: "Lena", face: "/f/b.jpg", at: at(5) },
      { id: "a", name: "Ruth", face: null, at: at(9) },
      { id: "c", name: "Daniel", face: null, at: at(3) },
      { id: "d", name: "Karl", face: null, at: at(2) },
    ];
    expect(pickResponders(answers).map((person) => person.name)).toEqual(["Ruth", "Lena", "Daniel"]);
    expect(pickResponders([])).toEqual([]);
  });
});

describe("hearts on a comment", () => {
  let db: Db;
  beforeAll(async () => {
    db = await openLocalDb();
    await db.insert(members).values([
      { id: "ansmember1", name: "Lena", role: "owner" },
      { id: "ansmember2", name: "Karl", role: "member" },
    ]);
    await db.insert(memories).values({ id: "ansmemory1", kind: "story", title: "A day by the lake", text: "" });
    await db.insert(comments).values([
      { id: "anscomment1", memoryId: "ansmemory1", memberId: "ansmember1", text: "So beautiful" },
      { id: "anscomment2", memoryId: "ansmemory1", memberId: "ansmember2", text: "I remember it" },
    ]);
    await db.insert(commentHearts).values({ commentId: "anscomment1", memberId: "ansmember2" });
  });

  it("come with each comment, by name", async () => {
    const list = await memoryComments(db, "ansmemory1");
    expect(list.map((comment) => [comment.id, comment.hearts.map((person) => person.name)])).toEqual([
      ["anscomment1", ["Karl"]],
      ["anscomment2", []],
    ]);
  });
});
