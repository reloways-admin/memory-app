/**
 * One printed page of the whole life (app/poster): every memory as a small tile in time order (the
 * grid, like a phone's gallery), or one photo built from all the others (the mosaic). Here the
 * page's measures and the choices that need no browser: where the tiles go, which tile fills which
 * cell of the mosaic, and a PDF around the finished picture. The drawing is in
 * components/poster/PosterMaker.tsx.
 */

/** A5 at 300 dots an inch: 148 × 210 mm. */
export const A5 = { width: 1748, height: 2480, widthPt: 419.53, heightPt: 595.28 } as const;
export const MM = A5.width / 148;

export type Box = { x: number; y: number; w: number; h: number };

export type GridLayout = {
  cols: number;
  rows: number;
  /** One tile's width and height (nearly square), and the space between tiles. */
  tileW: number;
  tileH: number;
  gap: number;
  /** Where the tiles start: the whole grid is centred in the area. */
  x: number;
  y: number;
};

/**
 * The tiles of `count` memories filling `area` as fully as can be with nearly square tiles: the
 * number of columns whose tiles come out closest to square, no taller than 1.25 times their width
 * (with few memories the grid is then shorter than the area, and centred in it).
 */
export function gridLayout(count: number, area: Box): GridLayout {
  const n = Math.max(1, Math.floor(count));
  const gap = Math.max(2, Math.round(Math.sqrt((area.w * area.h) / n) * 0.05));
  let best: { cols: number; rows: number; tileW: number; tileH: number; score: number } | null = null;
  for (let cols = 1; cols <= n; cols++) {
    const tileW = (area.w - (cols - 1) * gap) / cols;
    if (tileW < 1) break;
    const rows = Math.ceil(n / cols);
    const tileH = (area.h - (rows - 1) * gap) / rows;
    if (tileH < 1) continue;
    const ratio = tileH / tileW;
    // Too tall a tile is cut back to 1.25 times its width: then the page is not filled.
    const kept = Math.min(tileH, tileW * 1.25);
    const filled = (rows * kept + (rows - 1) * gap) / area.h;
    const score = Math.abs(Math.log(Math.min(ratio, 1.25))) + (1 - filled);
    if (!best || score < best.score) best = { cols, rows, tileW, tileH: kept, score };
  }
  const { cols, rows, tileW, tileH } = best ?? { cols: 1, rows: 1, tileW: area.w, tileH: Math.min(area.h, area.w * 1.25) };
  const height = rows * tileH + (rows - 1) * gap;
  return { cols, rows, tileW, tileH, gap, x: area.x, y: area.y + (area.h - height) / 2 };
}

/** Where the i-th tile goes; in a right-to-left language the rows run from the right. */
export function tileBox(layout: GridLayout, index: number, rtl: boolean, area: Box): Box {
  const row = Math.floor(index / layout.cols);
  const col = index % layout.cols;
  const width = layout.cols * layout.tileW + (layout.cols - 1) * layout.gap;
  const left = area.x + (area.w - width) / 2;
  const x = rtl ? left + width - (col + 1) * layout.tileW - col * layout.gap : left + col * (layout.tileW + layout.gap);
  return { x, y: layout.y + row * (layout.tileH + layout.gap), w: layout.tileW, h: layout.tileH };
}

/**
 * The years beside the grid: each year at the row where its first memory is, left out where it
 * would touch the year above it. `years` follows the tiles' order (null: no year, at the end).
 */
export function yearMarks(years: (number | null)[], layout: GridLayout, lineHeight: number): { year: number; row: number; y: number }[] {
  const out: { year: number; row: number; y: number }[] = [];
  let last: number | null = null;
  let lastY = -Infinity;
  years.forEach((year, index) => {
    if (year === null || year === last) return;
    last = year;
    const row = Math.floor(index / layout.cols);
    const y = layout.y + row * (layout.tileH + layout.gap) + layout.tileH / 2;
    if (y - lastY < lineHeight) return;
    lastY = y;
    out.push({ year, row, y });
  });
  return out;
}

/** The mosaic's cells: about `count` nearly square cells filling `area`. */
export function mosaicCells(area: Box, count: number): { cols: number; rows: number; cellW: number; cellH: number } {
  const side = Math.sqrt((area.w * area.h) / Math.max(1, count));
  const cols = Math.max(1, Math.round(area.w / side));
  const rows = Math.max(1, Math.round(area.h / side));
  return { cols, rows, cellW: area.w / cols, cellH: area.h / rows };
}

/** How many cells for `photos` photos: enough to show the picture, never so many that a photo is a dot. */
export function mosaicCount(photos: number): number {
  return Math.min(5200, Math.max(2600, photos));
}

/**
 * Which photo fills each cell of the mosaic: the one whose colour is nearest the picture's there,
 * a photo used often costing a little more each time (so all of them come in), and never the
 * same photo as the cell before it or above it. Colours are [r, g, b] (0–255); cells go row by
 * row. `order` is the order the cells are filled in (a shuffled one spreads the photos evenly).
 */
export function pickTiles(cells: number[][], tiles: number[][], cols: number, order?: number[]): number[] {
  const out = new Array<number>(cells.length).fill(-1);
  if (tiles.length === 0) return out;
  const count = tiles.length;
  const flat = new Float64Array(count * 3);
  tiles.forEach(([r, g, b], t) => flat.set([r, g, b], t * 3));
  const uses = new Float64Array(count);
  // Each use costs as much as a colour somewhat off (the picture is laid over them, so the photos'
  // own colours need not be exact): less when every photo must come in many times.
  const perUse = 12000 / Math.max(1, cells.length / count);
  for (const cell of order ?? cells.map((_, i) => i)) {
    const [r, g, b] = cells[cell];
    const near: number[] = [];
    const col = cell % cols;
    for (const other of [cell - 1, cell + 1, cell - cols, cell + cols, cell - cols - 1, cell - cols + 1, cell + cols - 1, cell + cols + 1]) {
      if (other < 0 || other >= cells.length || Math.abs((other % cols) - col) > 1) continue;
      if (out[other] >= 0) near.push(out[other]);
    }
    let best = 0;
    let bestScore = Infinity;
    for (let t = 0; t < count; t++) {
      if (count > 9 && near.includes(t)) continue;
      const dr = flat[t * 3] - r;
      const dg = flat[t * 3 + 1] - g;
      const db = flat[t * 3 + 2] - b;
      // Green counts most and blue least, as the eye sees them.
      const score = 2 * dr * dr + 4 * dg * dg + 3 * db * db + perUse * uses[t];
      if (score < bestScore) {
        bestScore = score;
        best = t;
      }
    }
    out[cell] = best;
    uses[best]++;
  }
  return out;
}

/** The same shuffle every time for the same number (the page looks the same when made again). */
export function shuffled(count: number, seed = 1): number[] {
  const out = Array.from({ length: count }, (_, i) => i);
  let state = seed >>> 0 || 1;
  for (let i = count - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Where to cut a photo to fill a box of another shape, keeping a face (parts of the photo, 0–1) in
 * view when there is one, else the middle. Returns the part of the photo to draw, in its pixels.
 */
export function coverCrop(photo: { w: number; h: number }, box: { w: number; h: number }, face?: Box | null): Box {
  const scale = Math.max(box.w / photo.w, box.h / photo.h);
  const w = box.w / scale;
  const h = box.h / scale;
  const centreX = face ? (face.x + face.w / 2) * photo.w : photo.w / 2;
  // A face a little above the middle, as in a portrait.
  const centreY = face ? (face.y + face.h / 2) * photo.h + h * 0.08 : photo.h / 2;
  const x = Math.min(Math.max(0, centreX - w / 2), photo.w - w);
  const y = Math.min(Math.max(0, centreY - h / 2), photo.h - h);
  return { x, y, w, h };
}

/** A file name without the characters a computer won't take in one. */
export function fileName(parts: (string | null | undefined)[], ext: string): string {
  const base = parts
    .filter((part): part is string => !!part && !!part.trim())
    .join(" ")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);
  return `${base || "A5"}.${ext}`;
}

/**
 * A PDF of one page (the page's size in points) with one JPEG filling it, so a print shop prints it
 * at exactly that size. Written by hand: the JPEG goes in as it is (DCTDecode).
 */
export function pdfWithJpeg(jpeg: Uint8Array, pixels: { width: number; height: number }, page: { width: number; height: number }): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (part: Uint8Array | string) => {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (body: string | (() => void)) => {
    offsets.push(length);
    push(`${offsets.length} 0 obj\n`);
    if (typeof body === "string") push(body);
    else body();
    push("\nendobj\n");
  };
  const w = page.width.toFixed(2);
  const h = page.height.toFixed(2);
  const draw = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
  push("%PDF-1.4\n%âãÏÓ\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  object(() => {
    push(`<< /Type /XObject /Subtype /Image /Width ${pixels.width} /Height ${pixels.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
    push(jpeg);
    push("\nendstream");
  });
  object(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  const xref = length;
  push(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
  for (const offset of offsets) push(`${String(offset).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** How many tiles go in one row of a sheet of tiles (app/poster/tiles): sheets stay under 2400 px wide. */
export function sheetCols(size: number): number {
  return Math.max(1, Math.floor(2400 / size));
}

/** How many tiles one sheet holds. */
export function sheetCount(size: number): number {
  return Math.min(150, sheetCols(size) ** 2);
}

/** The colour of a word tile's quote mark: the note colours of the wall (app/globals.css .note-0 … .note-4, lib/wall.ts noteTone). */
export const NOTE_ACCENTS = ["#e8920c", "#4fa36b", "#3d86c6", "#8a6ad0", "#e0664f"] as const;

export function noteAccent(id: string): string {
  let sum = 0;
  for (const char of id) sum = (sum * 31 + char.charCodeAt(0)) % 9973;
  return NOTE_ACCENTS[sum % 5];
}
