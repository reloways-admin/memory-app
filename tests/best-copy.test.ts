import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { isBestPath } from "@/lib/storage";
import { BEST_BIG, bigAsker, type PreparedPhoto } from "@/components/add/photo-files";

const prepared = (bytes: number | null, big: boolean): PreparedPhoto => ({
  full: new Blob(["f"]),
  thumb: new Blob(["t"]),
  best: bytes === null ? null : new Blob([new Uint8Array(bytes)]),
  bestBig: big,
  width: 2048,
  height: 1536,
  takenAt: null,
  lat: null,
  lng: null,
});

afterEach(() => vi.unstubAllGlobals());

describe("a photo's high-quality copy for downloading", () => {
  it("lives next to its photo as best.jpg, nowhere else", () => {
    expect(isBestPath("m/abcd1234/best.jpg", "abcd1234")).toBe(true);
    expect(isBestPath("m/abcd1234/best.jpg", "other123")).toBe(false);
    expect(isBestPath("m/abcd1234/full.jpg", "abcd1234")).toBe(false);
    expect(isBestPath("m/abcd1234/../best.jpg", "abcd1234")).toBe(false);
  });

  it("is kept without asking when it is of a usual size", () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal("window", { confirm });
    const ask = bigAsker((mb) => `${mb} MB?`);
    const photo = prepared(1000, false);
    ask(photo);
    expect(confirm).not.toHaveBeenCalled();
    expect(photo.best).not.toBeNull();
  });

  it("asks once for an unusually big one, and the answer holds for the rest of that upload", () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal("window", { confirm });
    const ask = bigAsker((mb) => `${mb} MB?`);
    const first = prepared(BEST_BIG + 1, true);
    const second = prepared(BEST_BIG + 1, true);
    const usual = prepared(1000, false);
    ask(first);
    ask(second);
    ask(usual);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0]).toEqual(["6 MB?"]);
    expect(first.best).toBeNull();
    expect(second.best).toBeNull();
    expect(usual.best).not.toBeNull();
  });

  it("keeps the big ones when the person says yes", () => {
    vi.stubGlobal("window", { confirm: vi.fn(() => true) });
    const ask = bigAsker(() => "?");
    const photo = prepared(BEST_BIG + 1, true);
    ask(photo);
    expect(photo.best).not.toBeNull();
  });
});
