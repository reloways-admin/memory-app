import { describe, expect, it } from "vitest";
import { senderFaces, type ThreadItem } from "@/lib/thread";

const say = (from: string, own = false): ThreadItem => ({ at: null, from, own, text: "…" });
const faces = {
  own: "/p/ruth.jpg",
  members: [
    { name: "Daniel Weiss", face: "/media/daniel.jpg" },
    { name: "Lena Berger", face: null },
    { name: "Anna Koch", face: "/media/anna.jpg" },
    { name: "Anna Roth", face: "/media/anna-r.jpg" },
  ],
};

describe("the photo beside each sender of a chat", () => {
  it("gives the remembered person theirs, and in a chat of two, the one who brought it theirs", () => {
    const thread = [say("Ruth ✨", true), say("Dani"), say("Ruth ✨", true)];
    expect(senderFaces(thread, faces, { face: "/media/daniel.jpg" })).toEqual({ "Ruth ✨": "/p/ruth.jpg", Dani: "/media/daniel.jpg" });
  });

  it("in a group, finds members by their whole name or a first name only one of them has", () => {
    const thread = [say("Ruth", true), say("daniel weiss"), say("Lena"), say("Karl")];
    expect(senderFaces(thread, faces, { face: "/media/someone.jpg" })).toEqual({
      Ruth: "/p/ruth.jpg",
      "daniel weiss": "/media/daniel.jpg",
      Lena: null,
      Karl: null,
    });
  });

  it("does not guess between two members with the same first name", () => {
    const thread = [say("Ruth", true), say("Anna"), say("Anna Roth")];
    expect(senderFaces(thread, faces, null)).toEqual({ Ruth: "/p/ruth.jpg", Anna: null, "Anna Roth": "/media/anna-r.jpg" });
  });

  it("leaves the initial when nothing is known", () => {
    expect(senderFaces([say("Ruth", true), say("Miriam")], { own: null, members: [] }, null)).toEqual({ Ruth: null, Miriam: null });
  });
});
