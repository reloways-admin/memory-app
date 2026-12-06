import { describe, expect, it } from "vitest";
import { decodePattern, decodeYunet, encodePattern, faceSquare, insideTile, iou, keepBest, moveFound, readSquare, tiles, unitLength } from "@/lib/face-model";

/** YuNet's outputs with nothing found, and one face put in a cell of the 32-pixel grid. */
function outputs(face?: { row: number; col: number; score: number }) {
  const out: Record<string, Float32Array> = {};
  for (const stride of [8, 16, 32]) {
    const cells = (640 / stride) ** 2;
    out[`cls_${stride}`] = new Float32Array(cells);
    out[`obj_${stride}`] = new Float32Array(cells);
    out[`bbox_${stride}`] = new Float32Array(cells * 4);
    out[`kps_${stride}`] = new Float32Array(cells * 10);
  }
  if (face) {
    const i = face.row * 20 + face.col;
    out.cls_32[i] = face.score;
    out.obj_32[i] = face.score;
    // Box centre half a cell in, 2 cells wide (e^ln2 · 32 = 64 px) and 3 high.
    out.bbox_32.set([0.5, 0.5, Math.log(2), Math.log(3)], i * 4);
    out.kps_32.set([0.25, 0.25, 0.75, 0.25, 0.5, 0.5, 0.3, 0.75, 0.7, 0.75], i * 10);
  }
  return out;
}

describe("reading YuNet", () => {
  it("finds nothing in empty outputs", () => {
    expect(decodeYunet(outputs())).toEqual([]);
  });

  it("reads a face's box, points and score from its grid cell", () => {
    const [face, ...rest] = decodeYunet(outputs({ row: 4, col: 10, score: 0.9 }));
    expect(rest).toEqual([]);
    expect(face.score).toBeCloseTo(0.9);
    // Centre (10.5 · 32, 4.5 · 32) = (336, 144); 64 by 96.
    expect(face.x).toBeCloseTo(336 - 32);
    expect(face.y).toBeCloseTo(144 - 48);
    expect(face.w).toBeCloseTo(64);
    expect(face.h).toBeCloseTo(96);
    expect(face.points.slice(0, 4)).toEqual([328, 136, 344, 136]);
  });

  it("leaves out faces it isn't sure of", () => {
    expect(decodeYunet(outputs({ row: 4, col: 10, score: 0.5 }))).toEqual([]);
  });
});

describe("boxes", () => {
  it("measures overlap", () => {
    expect(iou({ x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 0, w: 10, h: 10 })).toBe(1);
    expect(iou({ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 20, w: 5, h: 5 })).toBe(0);
    expect(iou({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 0, w: 10, h: 10 })).toBeCloseTo(50 / 150);
  });

  it("keeps the surest box of each face", () => {
    const kept = keepBest([
      { x: 0, y: 0, w: 10, h: 10, score: 0.7 },
      { x: 1, y: 1, w: 10, h: 10, score: 0.95 },
      { x: 50, y: 50, w: 10, h: 10, score: 0.8 },
    ]);
    expect(kept.map((face) => face.score)).toEqual([0.95, 0.8]);
  });

  it("moves a face to other pixels", () => {
    const face = moveFound({ x: 10, y: 20, w: 30, h: 40, score: 1, points: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }, 2, 100, 200);
    expect(face).toMatchObject({ x: 120, y: 240, w: 60, h: 80 });
    expect(face.points.slice(0, 2)).toEqual([102, 204]);
  });

  it("covers a big photo with overlapping tiles, and keeps whole faces only", () => {
    const at = tiles(1280, 960);
    expect(at[0]).toEqual({ x: 0, y: 0 });
    expect(at.at(-1)).toEqual({ x: 640, y: 320 });
    expect(new Set(at.map((tile) => `${tile.x},${tile.y}`)).size).toBe(at.length);
    expect(tiles(500, 400)).toEqual([{ x: 0, y: 0 }]);
    expect(insideTile({ x: 100, y: 100, w: 50, h: 50 }, { x: 0, y: 0 }, 1280, 960)).toBe(true);
    expect(insideTile({ x: 620, y: 100, w: 50, h: 50 }, { x: 0, y: 0 }, 1280, 960)).toBe(false);
    expect(insideTile({ x: 1250, y: 100, w: 40, h: 50 }, { x: 640, y: 0 }, 1280, 960)).toBe(true);
  });
});

describe("the square FaceNet reads", () => {
  const face = { x: 40, y: 40, w: 20, h: 20, score: 1, points: [45, 48, 55, 48, 50, 52, 46, 56, 54, 56] };

  it("is the face with a little room, level eyes as they are", () => {
    const at = faceSquare(face, 160, 0.2);
    // The square's middle lands on the face's middle; its corners 12 pixels out.
    expect(at.ax * 80 + at.bx * 80 + at.cx).toBeCloseTo(50);
    expect(at.ay * 80 + at.by * 80 + at.cy).toBeCloseTo(50);
    expect(at.cx).toBeCloseTo(38);
    expect(at.cy).toBeCloseTo(38);
    expect(at.bx).toBeCloseTo(0);
  });

  it("turns a tilted face so the eyes are level", () => {
    const tilted = { ...face, points: [45, 45, 55, 55, 50, 52, 46, 56, 54, 56] };
    const at = faceSquare(tilted, 160, 0.2);
    // Along the square's top edge, the photo is read downwards at 45 degrees.
    expect(at.ay / at.ax).toBeCloseTo(1);
  });

  it("reads pixels as numbers around 0, and grey outside the photo", () => {
    const pixels = new Uint8Array(4 * 4 * 3).fill(255);
    const out = readSquare(pixels, 4, 4, 3, faceSquare({ x: 0, y: 0, w: 4, h: 4, score: 1, points: [1, 1, 3, 1, 2, 2, 1, 3, 3, 3] }, 8, 0), 8);
    expect(out.length).toBe(3 * 64);
    expect(out[3 * 8 + 3]).toBeCloseTo((255 - 127.5) / 128);
    const outside = readSquare(pixels, 4, 4, 3, faceSquare({ x: 100, y: 100, w: 4, h: 4, score: 1, points: [] }, 8, 0), 8);
    expect(outside.every((n) => n === 0)).toBe(true);
  });
});

describe("patterns as text", () => {
  it("comes back the same", () => {
    const pattern = unitLength(Float32Array.from({ length: 512 }, (_, i) => Math.sin(i)));
    const back = decodePattern(encodePattern(pattern));
    expect(back.length).toBe(512);
    expect(Array.from(back)).toEqual(Array.from(pattern));
    expect(back.reduce((sum, n) => sum + n * n, 0)).toBeCloseTo(1);
  });

  it("refuses text of the wrong length", () => {
    expect(decodePattern(encodePattern(new Float32Array(10))).length).toBe(0);
  });
});
