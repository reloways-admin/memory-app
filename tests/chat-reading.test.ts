import { describe, expect, it } from "vitest";
import { linesAfter } from "@/lib/chat-reading";

const lines = [
  { i: 0, at: "2024-02-20T09:00:00" },
  { i: 1, at: "2024-10-01T21:14:00" },
  { i: 2, at: null },
  { i: 3, at: "2024-10-01T21:15:00" },
  { i: 4, at: null },
  { i: 5, at: "2024-10-02T08:00:00" },
];

describe("linesAfter", () => {
  it("keeps the whole chat when nothing was read yet", () => {
    expect(linesAfter(lines, null)).toEqual(lines);
  });

  it("starts with the first message sent after the last one read, even on the same day", () => {
    expect(linesAfter(lines, "2024-10-01T21:14:00").map((line) => line.i)).toEqual([3, 4, 5]);
  });

  it("keeps messages without a time once past that point", () => {
    expect(linesAfter(lines, "2024-10-01T21:15:00").map((line) => line.i)).toEqual([5]);
    expect(linesAfter(lines, "2024-02-20T09:00:00").map((line) => line.i)).toEqual([1, 2, 3, 4, 5]);
  });

  it("leaves nothing when the chat was read to its end", () => {
    expect(linesAfter(lines, "2024-10-02T08:00:00")).toEqual([]);
  });
});
