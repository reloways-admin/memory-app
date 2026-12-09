"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import {
  A5,
  coverCrop,
  fileName,
  gridLayout,
  MM,
  mosaicCells,
  mosaicCount,
  noteAccent,
  pdfWithJpeg,
  pickTiles,
  sheetCols,
  sheetCount,
  shuffled,
  tileBox,
  yearMarks,
  type Box,
} from "@/lib/poster";

/** One memory, in time order: its id; "p" a photo (or a video's frame), "w" words (a conversation or a story), "a" a recording; its year; 1 when in the selection. */
export type PosterItem = [string, "p" | "w" | "a", number | null, 0 | 1];
/** A photo the mosaic may be made of, with where their face is on it (parts of the photo, 0–1). */
export type PosterPhoto = { id: string; src: string; thumb: string; face: Box | null };

type Tile = { sheet: ImageBitmap; sx: number; sy: number; color: [number, number, number] };

const PAPER = "#ffffff";
const INK = "#1b1a18";
const SOFT = "#8f897d";
const WORDS = "#f3ede1";
const EMPTY = "#e9e4da";
const SIDE_BY_SIDE = 4;

/** The grid page: the name and years on top, the years in a narrow column beside the tiles. */
function gridArea(rtl: boolean): Box {
  const side = 10 * MM;
  const rail = 8 * MM;
  const railGap = 1.5 * MM;
  const top = 28 * MM;
  return { x: rtl ? side : side + rail + railGap, y: top, w: A5.width - 2 * side - rail - railGap, h: A5.height - top - 13 * MM };
}

/** The mosaic page: the picture, with the name and years below it; or the picture alone, edge to edge. */
function mosaicArea(caption: boolean): Box {
  return caption ? { x: 8 * MM, y: 8 * MM, w: A5.width - 16 * MM, h: A5.height - 32 * MM } : { x: 0, y: 0, w: A5.width, h: A5.height };
}

/** How much of the big photo is laid over the small ones: light shows more of them, strong a sharper face. */
const STRENGTH = { light: 0.3, normal: 0.5, strong: 0.7 } as const;
type Strength = keyof typeof STRENGTH;

/** How big each small photo is fetched: big enough for the grid's tiles and the mosaic's cells. */
function tileSize(count: number, rtl: boolean): number {
  const layout = gridLayout(count, gridArea(rtl));
  const needed = Math.max(layout.tileW, layout.tileH);
  return Math.min(320, Math.max(40, Math.ceil(needed / 8) * 8));
}

/** Each tile's colour: its sheet drawn 4 × 4 pixels a tile, and those averaged. */
function sheetColors(sheet: ImageBitmap, count: number, size: number): [number, number, number][] {
  const cols = sheetCols(size);
  const rows = Math.ceil(count / cols);
  const canvas = document.createElement("canvas");
  canvas.width = Math.min(cols, count) * 4;
  canvas.height = rows * 4;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return Array.from({ length: count }, () => [200, 195, 185]);
  context.imageSmoothingQuality = "high";
  context.drawImage(sheet, 0, 0, canvas.width, canvas.height);
  const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
  return Array.from({ length: count }, (_, index) => {
    const x0 = (index % cols) * 4;
    const y0 = Math.floor(index / cols) * 4;
    let r = 0;
    let g = 0;
    let b = 0;
    for (let y = y0; y < y0 + 4; y++) {
      for (let x = x0; x < x0 + 4; x++) {
        const at = (y * canvas.width + x) * 4;
        r += data[at];
        g += data[at + 1];
        b += data[at + 2];
      }
    }
    return [r / 16, g / 16, b / 16];
  });
}

/** The small photos, a sheet of up to 150 at a time (app/poster/tiles), a few sheets side by side. */
async function loadTiles(ids: string[], size: number, onSheet: (count: number) => void, signal: AbortSignal): Promise<{ tiles: Map<string, Tile>; failed: number }> {
  const per = sheetCount(size);
  const batches: string[][] = [];
  for (let start = 0; start < ids.length; start += per) batches.push(ids.slice(start, start + per));
  const tiles = new Map<string, Tile>();
  let failed = 0;
  let next = 0;
  const one = async (batch: string[]) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch(`/poster/tiles?size=${size}&ids=${batch.join(",")}`, { signal });
        if (!response.ok) throw new Error(String(response.status));
        const sheet = await createImageBitmap(await response.blob());
        const colors = sheetColors(sheet, batch.length, size);
        const cols = sheetCols(size);
        batch.forEach((id, index) => tiles.set(id, { sheet, sx: (index % cols) * size, sy: Math.floor(index / cols) * size, color: colors[index] }));
        return;
      } catch (error) {
        if (signal.aborted) throw error;
      }
    }
    failed += batch.length;
  };
  await Promise.all(
    Array.from({ length: Math.min(SIDE_BY_SIDE, batches.length) }, async () => {
      while (next < batches.length) {
        const batch = batches[next++];
        await one(batch);
        onSheet(batch.length);
      }
    }),
  );
  return { tiles, failed };
}

function rounded(context: CanvasRenderingContext2D, box: Box, draw: () => void) {
  const radius = Math.min(box.w, box.h) * 0.06;
  if (radius < 1.5) return draw();
  context.save();
  context.beginPath();
  context.roundRect(box.x, box.y, box.w, box.h, radius);
  context.clip();
  draw();
  context.restore();
}

/** A square small photo into a box of nearly the same shape, cut from its middle. */
function drawTile(context: CanvasRenderingContext2D, tile: Tile, size: number, box: Box) {
  const aspect = box.w / box.h;
  const sw = aspect >= 1 ? size : size * aspect;
  const sh = aspect >= 1 ? size / aspect : size;
  context.drawImage(tile.sheet, tile.sx + (size - sw) / 2, tile.sy + (size - sh) / 2, sw, sh, box.x, box.y, box.w, box.h);
}

/** Words or a voice: light paper, with the note's coloured quote mark (or three bars for a voice). */
function drawWords(context: CanvasRenderingContext2D, id: string, kind: "w" | "a", box: Box, font: string) {
  context.fillStyle = WORDS;
  context.fillRect(box.x, box.y, box.w, box.h);
  context.fillStyle = noteAccent(id);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  if (kind === "a") {
    const bar = Math.max(1, box.w * 0.09);
    [0.28, 0.5, 0.36].forEach((height, i) => context.fillRect(cx + (i - 1) * bar * 2 - bar / 2, cy - (box.h * height) / 2, bar, box.h * height));
    return;
  }
  if (box.w < 24) {
    context.beginPath();
    context.arc(cx, cy, box.w * 0.16, 0, Math.PI * 2);
    context.fill();
    return;
  }
  context.font = `700 ${Math.round(box.h * 0.9)}px ${font}`;
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  context.fillText("”", cx, box.y + box.h * 0.92);
}

function heading(context: CanvasRenderingContext2D, rtl: boolean, font: string, name: string, span: string | null, nameY: number, spanY: number, nameSize: number, spanSize: number) {
  context.direction = rtl ? "rtl" : "ltr";
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  context.fillStyle = INK;
  context.font = `600 ${Math.round(nameSize)}px ${font}`;
  context.fillText(name, A5.width / 2, nameY);
  if (span) {
    context.direction = "ltr";
    context.fillStyle = SOFT;
    context.font = `400 ${Math.round(spanSize)}px ${font}`;
    context.fillText(span, A5.width / 2, spanY);
  }
}

function drawGrid(canvas: HTMLCanvasElement, list: PosterItem[], tiles: Map<string, Tile>, size: number, text: { name: string; span: string | null; counts: string }, rtl: boolean, font: string) {
  canvas.width = A5.width;
  canvas.height = A5.height;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.fillStyle = PAPER;
  context.fillRect(0, 0, A5.width, A5.height);
  heading(context, rtl, font, text.name, text.span, 15 * MM, 21.5 * MM, 5.6 * MM, 3 * MM);
  const area = gridArea(rtl);
  const layout = gridLayout(list.length, area);
  context.imageSmoothingQuality = "high";
  list.forEach(([id, kind], index) => {
    const box = tileBox(layout, index, rtl, area);
    rounded(context, box, () => {
      const tile = kind === "p" ? tiles.get(id) : undefined;
      if (tile) drawTile(context, tile, size, box);
      else if (kind === "p") {
        context.fillStyle = EMPTY;
        context.fillRect(box.x, box.y, box.w, box.h);
      } else drawWords(context, id, kind, box, font);
    });
  });
  // The years beside the rows where each begins.
  const yearSize = 2.5 * MM;
  context.direction = "ltr";
  context.textBaseline = "middle";
  context.fillStyle = SOFT;
  context.font = `500 ${Math.round(yearSize)}px ${font}`;
  context.textAlign = rtl ? "left" : "right";
  const railX = rtl ? area.x + area.w + 1.5 * MM : area.x - 1.5 * MM;
  for (const mark of yearMarks(list.map((item) => item[2]), layout, yearSize * 1.3)) context.fillText(String(mark.year), railX, mark.y);
  context.direction = rtl ? "rtl" : "ltr";
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  context.font = `400 ${Math.round(2.4 * MM)}px ${font}`;
  context.fillText(text.counts, A5.width / 2, A5.height - 6.5 * MM);
}

function drawMosaic(
  canvas: HTMLCanvasElement,
  photos: Tile[],
  size: number,
  target: ImageBitmap,
  face: Box | null,
  text: { name: string; span: string | null } | null,
  strength: number,
  rtl: boolean,
  font: string,
) {
  canvas.width = A5.width;
  canvas.height = A5.height;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.fillStyle = PAPER;
  context.fillRect(0, 0, A5.width, A5.height);
  const area = mosaicArea(!!text);
  const crop = coverCrop({ w: target.width, h: target.height }, area, face);
  const { cols, rows, cellW, cellH } = mosaicCells(area, mosaicCount(photos.length));
  // The picture's colour in each cell: drawn 4 × 4 pixels a cell, and those averaged.
  const small = document.createElement("canvas");
  small.width = cols * 4;
  small.height = rows * 4;
  const smallContext = small.getContext("2d", { willReadFrequently: true });
  if (!smallContext) return;
  smallContext.imageSmoothingQuality = "high";
  smallContext.drawImage(target, crop.x, crop.y, crop.w, crop.h, 0, 0, small.width, small.height);
  const data = smallContext.getImageData(0, 0, small.width, small.height).data;
  const cells: number[][] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let y = row * 4; y < row * 4 + 4; y++) {
        for (let x = col * 4; x < col * 4 + 4; x++) {
          const at = (y * small.width + x) * 4;
          r += data[at];
          g += data[at + 1];
          b += data[at + 2];
        }
      }
      cells.push([r / 16, g / 16, b / 16]);
    }
  }
  const chosen = pickTiles(
    cells,
    photos.map((tile) => tile.color),
    cols,
    shuffled(cells.length, 7),
  );
  context.imageSmoothingQuality = "high";
  chosen.forEach((tile, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    // Whole pixels, so no thin line shows between the cells.
    const x = Math.round(area.x + col * cellW);
    const y = Math.round(area.y + row * cellH);
    const box = { x, y, w: Math.round(area.x + (col + 1) * cellW) - x, h: Math.round(area.y + (row + 1) * cellH) - y };
    if (tile >= 0) drawTile(context, photos[tile], size, box);
  });
  // The picture itself over the small photos, seen through: from afar it is the picture.
  context.globalAlpha = strength;
  context.drawImage(target, crop.x, crop.y, crop.w, crop.h, area.x, area.y, area.w, area.h);
  context.globalAlpha = 1;
  if (text) heading(context, rtl, font, text.name, text.span, area.y + area.h + 11 * MM, area.y + area.h + 17 * MM, 4.6 * MM, 2.8 * MM);
}

/** The page as a file: the JPEG itself, or a PDF of exactly A5 around it. */
async function save(canvas: HTMLCanvasElement, kind: "pdf" | "jpg", name: string) {
  const jpeg = await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("encode"))), "image/jpeg", 0.92));
  const file =
    kind === "jpg"
      ? jpeg
      : new Blob([pdfWithJpeg(new Uint8Array(await jpeg.arrayBuffer()), { width: canvas.width, height: canvas.height }, { width: A5.widthPt, height: A5.heightPt })], { type: "application/pdf" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Every photo the viewer sees (app/poster/photos), by year, newest first, to choose the mosaic's
 * photo from; asked for when it opens. Escape or the shade behind closes it.
 */
function PhotoPicker({ lang, current, onPick, onClose }: { lang: Lang; current: string | null; onPick: (id: string) => void; onClose: () => void }) {
  const t = MESSAGES[lang];
  const [list, setList] = useState<[string, string, number | null][] | null>(null);
  const [failed, setFailed] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let gone = false;
    void fetch("/poster/photos")
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((data: { photos: [string, string, number | null][] }) => !gone && setList(data.photos))
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
    };
  }, []);

  // The page behind holds still while the picker is open; Escape closes it.
  useEffect(() => {
    const root = document.documentElement;
    const was = root.style.overflow;
    root.style.overflow = "hidden";
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = was;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const years: { year: number | null; photos: [string, string][] }[] = [];
  for (const [id, thumb, year] of list ?? []) {
    const last = years.at(-1);
    if (last && last.year === year) last.photos.push([id, thumb]);
    else years.push({ year, photos: [[id, thumb]] });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center" role="presentation">
      <button type="button" aria-label={t.common.close} onClick={onClose} className="sheet-fade absolute inset-0 bg-black/40" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={t.poster.pickTitle}
        tabIndex={-1}
        className="sheet-up relative flex max-h-[88dvh] w-full max-w-3xl flex-col rounded-t-[24px] bg-card shadow-2xl outline-none md:rounded-[24px]"
      >
        <div className="flex items-start justify-between gap-4 px-5 pb-3 pt-5 md:px-6">
          <div>
            <h2 className="font-display text-3xl font-medium">{t.poster.pickTitle}</h2>
            <p className="mt-1 text-sm text-soft">{t.poster.pickHelp}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t.common.close} className="grid size-10 shrink-0 place-items-center rounded-full text-2xl leading-none text-soft ring-1 ring-line hover:text-ink">
            ×
          </button>
        </div>
        <div className="overflow-y-auto px-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] md:px-6 md:pb-6">
          {!list && <p className="py-10 text-center text-sm text-soft">{failed ? t.poster.pickFailed : t.poster.pickLoading}</p>}
          {years.map((group) => (
            <section key={group.year ?? "none"} className="mt-4 first:mt-0">
              <h3 className="sticky top-0 z-10 bg-card py-1.5 text-sm font-medium text-soft">{group.year ?? t.poster.noYear}</h3>
              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6 md:grid-cols-8">
                {group.photos.map(([id, thumb]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={id === current}
                    onClick={() => onPick(id)}
                    className={`aspect-square overflow-hidden rounded-md ring-2 ring-offset-1 ring-offset-card ${id === current ? "ring-glow" : "ring-transparent hover:ring-line"}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- the site's own private photo, served as it is */}
                    <img src={thumb} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The font of the page, ready to draw with. */
async function pageFont(): Promise<string> {
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";
  await Promise.all([document.fonts.load(`600 40px ${font}`), document.fonts.load(`400 40px ${font}`)]).catch(() => undefined);
  return font;
}

/**
 * The printed page (app/poster): both ways side by side, each drawn at print size and shown
 * smaller, with its downloads. The small photos are fetched once (app/poster/tiles) and serve both.
 */
export function PosterMaker({
  lang,
  items,
  photos,
  name,
  span,
  closed,
}: {
  lang: Lang;
  items: PosterItem[];
  photos: PosterPhoto[];
  name: string;
  span: string | null;
  /** Sees only the selection: "all" is then the selection and their own personal memories. */
  closed: boolean;
}) {
  const t = MESSAGES[lang].poster;
  const rtl = lang === "he";
  const number = useMemo(() => new Intl.NumberFormat(lang === "he" ? "he-IL" : lang === "de" ? "de-DE" : "en-US"), [lang]);
  const both = items.some((item) => item[3] === 1) && items.some((item) => item[3] === 0);
  const [which, setWhich] = useState<"all" | "selection">("all");
  const list = useMemo(() => (which === "selection" ? items.filter((item) => item[3] === 1) : items), [items, which]);
  const photoIds = useMemo(() => list.filter((item) => item[1] === "p").map((item) => item[0]), [list]);
  const size = tileSize(list.length, rtl);
  const key = `${which}:${size}`;
  const [job, setJob] = useState<{ key: string; done: number; all: number; failed: number; tiles: Map<string, Tile> | null }>({ key: "", done: 0, all: 0, failed: 0, tiles: null });
  const cache = useRef(new Map<string, Tile>());
  const [chosen, setChosen] = useState(0);
  // A photo chosen from all of them: the page comes again with it first in `photos` (app/poster ?photo=).
  const [wanted, setWanted] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [coming, startComing] = useTransition();
  const router = useRouter();
  const closePicker = useCallback(() => setPicking(false), []);
  const [target, setTarget] = useState<{ id: string; bitmap: ImageBitmap } | null>(null);
  const [drawn, setDrawn] = useState({ grid: "", mosaic: "" });
  const [strength, setStrength] = useState<Strength>("normal");
  const [caption, setCaption] = useState(true);
  const gridCanvas = useRef<HTMLCanvasElement>(null);
  const mosaicCanvas = useRef<HTMLCanvasElement>(null);
  const [saving, setSaving] = useState("");

  // The small photos for this page, those fetched before kept.
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      await Promise.resolve();
      const kept = cache.current;
      const missing = photoIds.filter((id) => !kept.has(`${size}:${id}`));
      let done = photoIds.length - missing.length;
      setJob({ key, done, all: photoIds.length, failed: 0, tiles: null });
      try {
        const { tiles, failed } = await loadTiles(
          missing,
          size,
          (count) => {
            done += count;
            if (!controller.signal.aborted) setJob((was) => (was.key === key ? { ...was, done } : was));
          },
          controller.signal,
        );
        for (const [id, tile] of tiles) kept.set(`${size}:${id}`, tile);
        const map = new Map<string, Tile>();
        for (const id of photoIds) {
          const tile = kept.get(`${size}:${id}`);
          if (tile) map.set(id, tile);
        }
        if (!controller.signal.aborted) setJob({ key, done: photoIds.length, all: photoIds.length, failed, tiles: map });
      } catch {
        // Left for another page or choice.
      }
    })();
    return () => controller.abort();
  }, [photoIds, size, key]);

  // The photo the mosaic is made of, in full.
  const wantedAt = wanted ? photos.findIndex((one) => one.id === wanted) : -1;
  const at = wantedAt >= 0 ? wantedAt : chosen;
  const photo = photos[at] ?? null;
  useEffect(() => {
    if (!photo) return;
    let gone = false;
    void (async () => {
      try {
        const response = await fetch(photo.src);
        if (!response.ok) return;
        const bitmap = await createImageBitmap(await response.blob(), { imageOrientation: "from-image" });
        if (!gone) setTarget({ id: photo.id, bitmap });
      } catch {
        // The mosaic waits for another photo.
      }
    })();
    return () => {
      gone = true;
    };
  }, [photo]);

  const ready = job.key === key && job.tiles ? job.tiles : null;
  const words = list.length - photoIds.length;
  const counts = t.counts(number.format(photoIds.length), words ? number.format(words) : null);

  useEffect(() => {
    if (!ready || !gridCanvas.current) return;
    const canvas = gridCanvas.current;
    void pageFont().then((font) => {
      drawGrid(canvas, list, ready, size, { name, span, counts }, rtl, font);
      setDrawn((was) => ({ ...was, grid: key }));
    });
  }, [ready, list, size, name, span, counts, rtl, key]);

  const mosaicKey = `${key}:${target?.id ?? ""}`;
  useEffect(() => {
    if (!ready || !target || !mosaicCanvas.current) return;
    const canvas = mosaicCanvas.current;
    const tiles = photoIds.flatMap((id) => {
      const tile = ready.get(id);
      return tile ? [tile] : [];
    });
    if (tiles.length === 0) return;
    const face = photos.find((one) => one.id === target.id)?.face ?? null;
    // Drawn again in place when the strength or the caption changes; the page stays shown meanwhile.
    void pageFont().then((font) => {
      drawMosaic(canvas, tiles, size, target.bitmap, face, caption ? { name, span } : null, STRENGTH[strength], rtl, font);
      setDrawn((was) => ({ ...was, mosaic: mosaicKey }));
    });
  }, [ready, target, photoIds, photos, size, name, span, rtl, mosaicKey, strength, caption]);

  async function download(which: "grid" | "mosaic", kind: "pdf" | "jpg") {
    const canvas = which === "grid" ? gridCanvas.current : mosaicCanvas.current;
    if (!canvas) return;
    setSaving(`${which}:${kind}`);
    try {
      await save(canvas, kind, fileName([name, which === "grid" ? t.gridFile : t.mosaicFile, which === "mosaic" && !caption ? t.bare : "", "A5"], kind));
    } finally {
      setSaving("");
    }
  }

  if (items.length === 0) return <p className="text-soft">{t.empty}</p>;

  const loading = !ready && (
    <div className="absolute inset-0 grid place-items-center p-6 text-center">
      <div className="w-full max-w-[16rem]">
        <p className="text-sm text-soft" aria-live="polite">
          {job.key === key && job.done < job.all ? t.loading(number.format(job.done), number.format(job.all)) : t.drawing}
        </p>
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full bg-glow transition-[width]" style={{ width: `${job.key === key && job.all ? Math.round((job.done / job.all) * 100) : 0}%` }} />
        </div>
      </div>
    </div>
  );

  const sheet = (canvas: React.RefObject<HTMLCanvasElement | null>, shown: boolean, label: string) => (
    <div className="relative mx-auto aspect-[148/210] w-full max-w-[26rem] overflow-hidden rounded-[3px] bg-white shadow-[0_1px_2px_rgb(0_0_0/0.10),0_14px_36px_rgb(0_0_0/0.10)] ring-1 ring-line">
      <canvas ref={canvas} role="img" aria-label={label} className={`block h-full w-full transition-opacity duration-500 ${shown ? "opacity-100" : "opacity-0"}`} />
      {!shown &&
        (loading || (
          <p className="absolute inset-0 grid place-items-center text-sm text-soft" aria-live="polite">
            {t.drawing}
          </p>
        ))}
    </div>
  );

  const buttons = (which: "grid" | "mosaic", shown: boolean) => (
    <div className="mt-5 flex flex-wrap items-center gap-2">
      <button type="button" disabled={!shown || !!saving} onClick={() => download(which, "pdf")} className="btn-primary rounded-full px-5 py-2.5 text-sm font-medium disabled:opacity-50">
        {saving === `${which}:pdf` ? t.drawing : t.pdf}
      </button>
      <button type="button" disabled={!shown || !!saving} onClick={() => download(which, "jpg")} className="rounded-full px-4 py-2.5 text-sm font-medium ring-1 ring-line hover:text-ink disabled:opacity-50">
        {t.jpg}
      </button>
      <span className="ms-1 text-xs text-soft">{t.size}</span>
    </div>
  );

  /** A small choice of two or three, like the one above the pages. */
  const choice = <T extends string>(label: string, value: T, options: [T, string][], onChange: (value: T) => void, help?: string) => (
    <div className="mt-4">
      <p className="text-xs text-soft">{label}</p>
      <div role="radiogroup" aria-label={label} className="mt-2 inline-flex flex-wrap rounded-full bg-paper p-1 ring-1 ring-line">
        {options.map(([option, text]) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={value === option}
            onClick={() => onChange(option)}
            className={`rounded-full px-3.5 py-1 text-sm ${value === option ? "bg-ink text-paper" : "text-soft hover:text-ink"}`}
          >
            {text}
          </button>
        ))}
      </div>
      {help && <p className="mt-1.5 text-xs text-soft">{help}</p>}
    </div>
  );

  const gridShown = drawn.grid === key;
  const mosaicShown = drawn.mosaic === mosaicKey && !!target && !coming && target.id === photo?.id;

  function pick(id: string) {
    setPicking(false);
    setWanted(id);
    startComing(() => router.replace(`/poster?photo=${id}`, { scroll: false }));
  }

  return (
    <div>
      {both && (
        <div role="radiogroup" aria-label={t.which} className="mb-6 inline-flex rounded-full bg-card p-1 ring-1 ring-line">
          {(["all", "selection"] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={which === value}
              onClick={() => setWhich(value)}
              className={`rounded-full px-4 py-1.5 text-sm ${which === value ? "bg-ink text-paper" : "text-soft hover:text-ink"}`}
            >
              {value === "all" ? (closed ? t.mine : t.all) : t.selection}
            </button>
          ))}
        </div>
      )}
      {job.key === key && job.failed > 0 && <p className="mb-4 text-sm text-soft">{t.failed(job.failed)}</p>}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="min-w-0 rounded-[var(--radius)] bg-card p-5 ring-1 ring-line md:p-6">
          <h2 className="font-display text-2xl">{t.grid}</h2>
          <p className="mt-1 text-sm text-soft">{t.gridHelp}</p>
          <div className="mt-5">{sheet(gridCanvas, gridShown, t.grid)}</div>
          {buttons("grid", gridShown)}
        </section>
        <section className="min-w-0 rounded-[var(--radius)] bg-card p-5 ring-1 ring-line md:p-6">
          <h2 className="font-display text-2xl">{t.mosaic}</h2>
          <p className="mt-1 text-sm text-soft">{t.mosaicHelp}</p>
          {photos.length === 0 || photoIds.length === 0 ? (
            <p className="mt-5 text-sm text-soft">{t.noMosaic}</p>
          ) : (
            <>
              <div className="mt-5">{sheet(mosaicCanvas, mosaicShown, t.mosaic)}</div>
              {buttons("mosaic", mosaicShown)}
              <div className="mt-5">
                <p className="text-xs text-soft">{t.choose}</p>
                {photos.length > 1 && (
                  <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
                    {photos.map((one, index) => (
                      <button
                        key={one.id}
                        type="button"
                        aria-pressed={index === at}
                        onClick={() => {
                          setWanted(null);
                          setChosen(index);
                        }}
                        className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg ring-2 ring-offset-2 ring-offset-card ${index === at ? "ring-glow" : "ring-transparent hover:ring-line"}`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element -- the site's own private photo, served as it is */}
                        <img src={one.thumb} alt="" className="h-full w-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
                <button type="button" onClick={() => setPicking(true)} className="mt-2 rounded-full px-4 py-2 text-sm font-medium ring-1 ring-line hover:text-ink">
                  {t.other}
                </button>
              </div>
              {picking && <PhotoPicker lang={lang} current={photo?.id ?? null} onPick={pick} onClose={closePicker} />}
              {choice(
                t.strength,
                strength,
                [
                  ["light", t.light],
                  ["normal", t.normal],
                  ["strong", t.strong],
                ],
                setStrength,
                t.strengthHelp,
              )}
              {choice(
                t.caption,
                caption ? "with" : "bare",
                [
                  ["with", t.withCaption],
                  ["bare", t.bare],
                ],
                (value) => setCaption(value === "with"),
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
