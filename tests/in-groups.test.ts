import { describe, expect, it } from "vitest";
import { eachAtMost, groupsOf } from "@/lib/in-groups";

describe("groupsOf", () => {
  it("cuts a long list into groups, in order", () => {
    const list = Array.from({ length: 213 }, (_, i) => i);
    const groups = groupsOf(list, 20);
    expect(groups).toHaveLength(11);
    expect(groups.every((group) => group.length <= 20)).toBe(true);
    expect(groups.at(-1)).toHaveLength(13);
    expect(groups.flat()).toEqual(list);
  });

  it("gives nothing for an empty list and never a group of zero", () => {
    expect(groupsOf([], 20)).toEqual([]);
    expect(groupsOf([1, 2, 3], 0)).toEqual([[1], [2], [3]]);
  });
});

describe("eachAtMost", () => {
  it("keeps the order and never runs more than the limit at once", async () => {
    let running = 0;
    let most = 0;
    const out = await eachAtMost(Array.from({ length: 25 }, (_, i) => i), 3, async (n) => {
      running++;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, (n * 7) % 5));
      running--;
      return n * 2;
    });
    expect(out).toEqual(Array.from({ length: 25 }, (_, i) => i * 2));
    expect(most).toBe(3);
  });

  it("stops starting new work after a failure", async () => {
    const started: number[] = [];
    await expect(
      eachAtMost(Array.from({ length: 30 }, (_, i) => i), 2, async (n) => {
        started.push(n);
        await new Promise((resolve) => setTimeout(resolve, 1));
        if (n === 3) throw new Error("upload");
        return n;
      }),
    ).rejects.toThrow("upload");
    expect(started.length).toBeLessThan(8);
  });

  it("works for an empty list", async () => {
    expect(await eachAtMost([], 3, async () => 1)).toEqual([]);
  });
});
