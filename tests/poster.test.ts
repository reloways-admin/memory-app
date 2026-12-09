import { describe, expect, it } from "vitest";
import { A5, coverCrop, fileName, gridLayout, MM, mosaicCells, mosaicCount, noteAccent, pdfWithJpeg, pickTiles, sheetCols, sheetCount, shuffled, tileBox, yearMarks } from "@/lib/poster";

const area = { x: 100, y: 300, w: 1400, h: 2000 };

describe("gridLayout", () => {
  for (const count of [1, 7, 60, 800, 5000]) {
    it(`fits ${count} memories in nearly square tiles`, () => {
      const layout = gridLayout(count, area);
      expect(layout.cols * layout.rows).toBeGreaterThanOrEqual(count);
      expect(layout.tileH / layout.tileW).toBeLessThanOrEqual(1.25 + 1e-9);
      expect(layout.tileH / layout.tileW).toBeGreaterThan(0.75);
      expect(layout.cols * layout.tileW + (layout.cols - 1) * layout.gap).toBeCloseTo(area.w, 5);
      const height = layout.rows * layout.tileH + (layout.rows - 1) * layout.gap;
      expect(height).toBeLessThanOrEqual(area.h + 1e-6);
      expect(layout.y).toBeGreaterThanOrEqual(area.y - 1e-6);
    });
  }

  it("fills the page when there are many", () => {
    const layout = gridLayout(5000, area);
    expect(layout.rows * layout.tileH + (layout.rows - 1) * layout.gap).toBeGreaterThan(area.h * 0.97);
  });

  it("runs the rows from the right in a right-to-left language", () => {
    const layout = gridLayout(60, area);
    const first = tileBox(layout, 0, true, area);
    const second = tileBox(layout, 1, true, area);
    expect(first.x + first.w).toBeCloseTo(area.x + area.w, 5);
    expect(second.x).toBeLessThan(first.x);
    expect(tileBox(layout, 0, false, area).x).toBeCloseTo(area.x, 5);
    expect(tileBox(layout, layout.cols, true, area).y).toBeGreaterThan(first.y);
  });
});

describe("yearMarks", () => {
  it("puts each year at its first row and leaves out one that would touch the one above", () => {
    const layout = gridLayout(12, { x: 0, y: 0, w: 400, h: 400 });
    const years = [2001, 2001, 2001, 2001, 2002, 2003, 2003, 2003, 2004, 2004, null, null];
    const marks = yearMarks(years, layout, layout.tileH * 0.5);
    expect(marks[0]).toMatchObject({ year: 2001, row: 0 });
    expect(marks.map((mark) => mark.year)).not.toContain(null);
    // 2002 and 2003 begin in the same row: only the first is written.
    const rows = marks.map((mark) => mark.row);
    expect(new Set(rows).size).toBe(rows.length);
  });
});

describe("mosaic", () => {
  it("makes about as many cells as asked, filling the area", () => {
    const cells = mosaicCells(area, 3000);
    expect(cells.cols * cells.cellW).toBeCloseTo(area.w, 5);
    expect(cells.rows * cells.cellH).toBeCloseTo(area.h, 5);
    expect(cells.cols * cells.rows).toBeGreaterThan(2700);
    expect(cells.cols * cells.rows).toBeLessThan(3300);
    expect(cells.cellW / cells.cellH).toBeGreaterThan(0.9);
  });

  it("keeps the number of cells between a picture and a dot", () => {
    expect(mosaicCount(40)).toBe(2600);
    expect(mosaicCount(4000)).toBe(4000);
    expect(mosaicCount(90000)).toBe(5200);
  });

  it("picks the nearest colour, and never the same photo beside itself", () => {
    const tiles = Array.from({ length: 12 }, (_, i) => [i * 20, i * 20, i * 20]);
    const cells = Array.from({ length: 16 }, () => [100, 100, 100]);
    const chosen = pickTiles(cells, tiles, 4);
    expect(chosen.every((tile) => tile >= 0)).toBe(true);
    // The nearest grey (5: 100) comes first.
    expect(chosen[0]).toBe(5);
    for (let i = 0; i < 16; i++) {
      if (i % 4 < 3) expect(chosen[i]).not.toBe(chosen[i + 1]);
      if (i + 4 < 16) expect(chosen[i]).not.toBe(chosen[i + 4]);
    }
  });

  it("brings almost every photo in when there are as many photos as cells", () => {
    const tiles = Array.from({ length: 100 }, (_, i) => [(i * 37) % 256, (i * 91) % 256, (i * 53) % 256]);
    // The picture's colours are those of the photos, in another order.
    const cells = shuffled(100, 3).map((i) => tiles[i].map((value) => Math.min(255, value + 6)));
    const chosen = pickTiles(cells, tiles, 10, shuffled(100, 7));
    expect(new Set(chosen).size).toBeGreaterThan(80);
  });

  it("shuffles the same way every time", () => {
    expect(shuffled(50, 7)).toEqual(shuffled(50, 7));
    expect([...shuffled(50, 7)].sort((a, b) => a - b)).toEqual(Array.from({ length: 50 }, (_, i) => i));
  });

  it("cuts around the face and stays inside the photo", () => {
    const photo = { w: 2048, h: 1536 };
    const box = { w: 1000, h: 1400 };
    const middle = coverCrop(photo, box);
    expect(middle.x).toBeCloseTo((2048 - middle.w) / 2, 5);
    const left = coverCrop(photo, box, { x: 0.02, y: 0.2, w: 0.1, h: 0.15 });
    expect(left.x).toBe(0);
    const right = coverCrop(photo, box, { x: 0.9, y: 0.2, w: 0.08, h: 0.15 });
    expect(right.x + right.w).toBeCloseTo(2048, 5);
    expect(right.w / right.h).toBeCloseTo(box.w / box.h, 5);
  });
});

describe("files", () => {
  it("names a file without characters a computer won't take", () => {
    expect(fileName(["Ruth: 1950/2020", "grid", "A5"], "pdf")).toBe("Ruth 1950 2020 grid A5.pdf");
    expect(fileName(["", null], "jpg")).toBe("A5.jpg");
  });

  it("writes a one-page A5 PDF whose table points at each object", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
    const pdf = pdfWithJpeg(jpeg, { width: A5.width, height: A5.height }, { width: A5.widthPt, height: A5.heightPt });
    const text = new TextDecoder("latin1").decode(pdf);
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("/MediaBox [0 0 419.53 595.28]");
    expect(text).toContain(`/Width ${A5.width} /Height ${A5.height}`);
    const xref = Number(text.match(/startxref\n(\d+)/)![1]);
    expect(text.slice(xref, xref + 4)).toBe("xref");
    const offsets = [...text.slice(xref).matchAll(/(\d{10}) 00000 n/g)].map((match) => Number(match[1]));
    expect(offsets).toHaveLength(5);
    offsets.forEach((offset, index) => expect(text.slice(offset, offset + 8)).toBe(`${index + 1} 0 obj\n`));
  });

  it("keeps a sheet of tiles under 2400 pixels and 150 tiles", () => {
    for (const size of [40, 64, 128, 320]) {
      expect(sheetCols(size) * size).toBeLessThanOrEqual(2400);
      expect(sheetCount(size)).toBeLessThanOrEqual(150);
      expect(Math.ceil(sheetCount(size) / sheetCols(size)) * size).toBeLessThanOrEqual(2400);
    }
  });

  it("gives a word tile one of the wall's note colours", () => {
    expect(["#e8920c", "#4fa36b", "#3d86c6", "#8a6ad0", "#e0664f"]).toContain(noteAccent("abc12345"));
    expect(MM).toBeCloseTo(11.81, 1);
  });
});
