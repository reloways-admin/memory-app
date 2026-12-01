import { describe, expect, it } from "vitest";
import { dhashFromGrey, gridGrey, hashDistance } from "@/lib/import/phash";

/** An RGBA picture from a function of (x, y) → grey 0–255. */
function picture(width: number, height: number, grey: (x: number, y: number) => number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const value = grey(x / width, y / height);
      data[i] = data[i + 1] = data[i + 2] = value;
      data[i + 3] = 255;
    }
  }
  return data;
}

describe("gridGrey", () => {
  it("averages every pixel of each cell", () => {
    const grid = gridGrey(picture(90, 80, () => 100), 90, 80);
    expect(grid).toHaveLength(72);
    expect(grid.every((value) => Math.abs(value - 100) < 0.01)).toBe(true);
  });

  it("gives the same fingerprint at any size, so every browser's small copy agrees", () => {
    const scene = (x: number, y: number) => 128 + 90 * Math.sin(x * 7) * Math.cos(y * 5) + (x > 0.5 ? 20 : 0);
    const small = dhashFromGrey(gridGrey(picture(320, 240, scene), 320, 240));
    const large = dhashFromGrey(gridGrey(picture(640, 480, scene), 640, 480));
    const odd = dhashFromGrey(gridGrey(picture(613, 459, scene), 613, 459));
    expect(hashDistance(small, large)).toBeLessThanOrEqual(2);
    expect(hashDistance(small, odd)).toBeLessThanOrEqual(2);
  });

  it("still tells different pictures apart", () => {
    const a = dhashFromGrey(gridGrey(picture(320, 240, (x) => 255 * x), 320, 240));
    const b = dhashFromGrey(gridGrey(picture(320, 240, (x) => 255 * (1 - x)), 320, 240));
    expect(hashDistance(a, b)).toBeGreaterThan(40);
  });
});

describe("fileFingerprint", () => {
  it("gives the same 16 hex digits for the same file, in any browser, and another for another file", async () => {
    const { fileFingerprint } = await import("@/lib/import/phash-browser");
    const bytes = new Uint8Array(5000).map((_, i) => (i * 7) % 256);
    const a = await fileFingerprint(new Blob([bytes]));
    const b = await fileFingerprint(new Blob([bytes.slice()]));
    const c = await fileFingerprint(new Blob([bytes.slice(1)]));
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(a).toBe(b);
    expect(c).not.toBe(a);
  });
});
