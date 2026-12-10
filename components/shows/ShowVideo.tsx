"use client";

import { useEffect, useRef, useState } from "react";
import type { StreamTargetChunk, WrappedCanvas } from "mediabunny";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { fileName } from "@/lib/poster";
import { MOVE, movingFor, type Move } from "@/lib/show-movement";
import { frameAt, frameCount, motionAt, openingOf, photoBox, readsRtl, VIDEO, videoParts, wrapLines, type TimedPart } from "@/lib/show-video";
import { ownTitle } from "@/lib/show-title";
import type { PlayerSlide } from "./ShowPlayer";

const BACKGROUND = "#0b0b0c";
const W = VIDEO.width;
const H = VIDEO.height;

type Fonts = { body: string; display: string };
type Texts = {
  name: string;
  /** The slideshow's own title (null: none was written, lib/show-title.ts). */
  title: string | null;
  span: string | null;
  end: string;
  /** The opening card's own words, and the place's main photo beside them (lib/player-slides.ts). */
  words: string | null;
  photo: string | null;
  /** The page reads right to left: the photo stands on the right, as in the player. */
  rtl: boolean;
};
type Look = { showWords: boolean; showDates: boolean; motion: boolean; endCard: boolean };
/** Where the video can go: straight into a file the person picks (Chrome, Edge), into memory, or nowhere. */
type Support = "checking" | "file" | "memory" | "none";
type Phase =
  | { kind: "ready" }
  | { kind: "making"; part: number; share: number; left: number | null }
  | { kind: "done"; size: number; url: string | null; name: string }
  | { kind: "stopped" }
  | { kind: "failed" };
type SavePicker = (options: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>;

class Stopped extends Error {}

function textStyle(context: CanvasRenderingContext2D, size: number, weight: number, family: string, color: string, rtl: boolean) {
  context.font = `${weight} ${Math.round(size)}px ${family}`;
  context.fillStyle = color;
  context.direction = rtl ? "rtl" : "ltr";
}

function lines(context: CanvasRenderingContext2D, text: string, width: number, most: number): string[] {
  return wrapLines(text, width, most, (line) => context.measureText(line).width);
}

/**
 * The title card, as in the player: the name small, the title large, the years below, then its own
 * words. With the main photo it stands whole in one half (never cut) and the words in the other.
 * With nothing written, the main photo alone, as a slide: the full height, growing slowly (zoom).
 */
function drawTitle(context: CanvasRenderingContext2D, fonts: Fonts, texts: Texts, photo: ImageBitmap | null, zoom: number | null = null) {
  if (!texts.title && !texts.words) {
    if (photo) {
      const box = photoBox(photo, { width: W, height: H }, zoom);
      context.drawImage(photo, box.x, box.y, box.w, box.h);
    }
    return;
  }
  const side = photo !== null;
  // The column the words stand in: the whole frame, or the half beside the photo.
  const column = side ? { left: texts.rtl ? 140 : W / 2 + 60, width: W / 2 - 200 } : { left: 180, width: W - 360 };
  if (photo) {
    const area = { x: texts.rtl ? W / 2 + 40 : 100, y: 110, w: W / 2 - 140, h: H - 220 };
    const scale = Math.min(area.w / photo.width, area.h / photo.height);
    const w = photo.width * scale;
    const h = photo.height * scale;
    context.drawImage(photo, area.x + (area.w - w) / 2, area.y + (area.h - h) / 2, w, h);
  }
  const big = side ? 96 : 128;
  textStyle(context, big, 400, fonts.display, "#fff", readsRtl(texts.title ?? ""));
  const title = texts.title ? lines(context, texts.title, column.width, side ? 3 : 2) : [];
  textStyle(context, 38, 400, fonts.body, "#fff", readsRtl(texts.words ?? ""));
  const words = texts.words ? lines(context, texts.words, Math.min(column.width, 1300), side ? 7 : 5) : [];
  const step = big * 1.1;
  const block = 34 + 56 + title.length * step + (texts.span ? 70 + 40 : 0) + (words.length ? 50 + words.length * 56 : 0);
  // Centered on their own; beside the photo, lined up on the side the page reads from.
  context.textAlign = side ? (texts.rtl ? "right" : "left") : "center";
  context.textBaseline = "middle";
  const x = side ? (texts.rtl ? column.left + column.width : column.left) : W / 2;
  let y = (H - block) / 2 + 17;
  textStyle(context, 30, 500, fonts.body, "rgba(255,255,255,0.6)", readsRtl(texts.name));
  context.fillText(texts.name, x, y);
  y += 17 + 56 + step / 2;
  textStyle(context, big, 400, fonts.display, "#fff", readsRtl(texts.title ?? ""));
  for (const line of title) {
    context.fillText(line, x, y);
    y += step;
  }
  y -= step / 2;
  if (texts.span) {
    textStyle(context, 40, 400, fonts.body, "rgba(255,255,255,0.7)", false);
    context.fillText(texts.span, x, y + 90);
    y += 110;
  }
  if (words.length) {
    y += 50 + 28;
    textStyle(context, 38, 400, fonts.body, "rgba(255,255,255,0.85)", readsRtl(texts.words ?? ""));
    for (const line of words) {
      context.fillText(line, x, y);
      y += 56;
    }
  }
}

/** The opening card's photo, ready to draw (null when there is none or it cannot be fetched). */
function openingPhoto(src: string | null): Promise<ImageBitmap | null> {
  if (!src) return Promise.resolve(null);
  return fetch(src)
    .then((response) => (response.ok ? response.blob() : Promise.reject(new Error(String(response.status)))))
    .then((blob) => createImageBitmap(blob))
    .catch(() => null);
}

/** The closing card: a small warm light, the name, and "with love". */
function drawEnd(context: CanvasRenderingContext2D, fonts: Fonts, texts: Texts) {
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.save();
  context.shadowColor = "rgba(255,173,51,0.55)";
  context.shadowBlur = 60;
  context.fillStyle = "#ffad33";
  context.beginPath();
  context.arc(W / 2, H / 2 - 150, 10, 0, Math.PI * 2);
  context.fill();
  context.restore();
  textStyle(context, 110, 400, fonts.display, "#fff", readsRtl(texts.name));
  context.fillText(lines(context, texts.name, W - 300, 1)[0] ?? "", W / 2, H / 2);
  textStyle(context, 40, 400, fonts.body, "rgba(255,255,255,0.7)", readsRtl(texts.end));
  context.fillText(texts.end, W / 2, H / 2 + 110);
}

/** A story: its title and words in the middle. */
function drawStory(context: CanvasRenderingContext2D, fonts: Fonts, slide: PlayerSlide) {
  context.textAlign = "center";
  context.textBaseline = "middle";
  textStyle(context, 84, 400, fonts.display, "#fff", readsRtl(slide.title ?? ""));
  const title = slide.title ? lines(context, slide.title, W - 400, 2) : [];
  textStyle(context, 46, 400, fonts.body, "rgba(255,255,255,0.85)", readsRtl(slide.words));
  const words = lines(context, slide.words, Math.min(1400, W - 400), title.length ? 7 : 9);
  const block = title.length * 100 + (title.length && words.length ? 50 : 0) + words.length * 70;
  let y = (H - block) / 2 + 35;
  textStyle(context, 84, 400, fonts.display, "#fff", readsRtl(slide.title ?? ""));
  for (const line of title) {
    context.fillText(line, W / 2, y + 15);
    y += 100;
  }
  if (title.length) y += 50;
  textStyle(context, 46, 400, fonts.body, "rgba(255,255,255,0.85)", readsRtl(slide.words));
  for (const line of words) {
    context.fillText(line, W / 2, y);
    y += 70;
  }
}

/** A photo's words, date and people at the bottom over a soft shade, as in the player. */
function drawCaption(context: CanvasRenderingContext2D, fonts: Fonts, slide: PlayerSlide, look: Look) {
  const meta = [look.showDates ? slide.date : null, slide.people].filter(Boolean).join(" · ");
  const words = look.showWords ? slide.words : "";
  if (!words && !meta) return;
  // The block keeps to the side its main words read from; each line keeps its own direction.
  const right = readsRtl(words || meta);
  const margin = 120;
  const width = Math.min(1500, W - margin * 2);
  textStyle(context, 52, 500, fonts.body, "#fff", readsRtl(words));
  const said = words ? lines(context, words, width, 3) : [];
  const height = said.length * 66 + (meta ? 50 : 0);
  const shade = context.createLinearGradient(0, H, 0, H - height - 280);
  shade.addColorStop(0, "rgba(0,0,0,0.75)");
  shade.addColorStop(0.5, "rgba(0,0,0,0.3)");
  shade.addColorStop(1, "rgba(0,0,0,0)");
  context.fillStyle = shade;
  context.fillRect(0, H - height - 280, W, height + 280);
  context.textAlign = right ? "right" : "left";
  context.textBaseline = "alphabetic";
  const x = right ? W - margin : margin;
  let y = H - 90 - height + 52;
  textStyle(context, 52, 500, fonts.body, "#fff", readsRtl(words));
  for (const line of said) {
    context.fillText(line, x, y);
    y += 66;
  }
  if (meta) {
    textStyle(context, 30, 500, fonts.body, "rgba(255,255,255,0.7)", readsRtl(meta));
    context.fillText(meta, x, y - 4);
  }
}

/** A slide's moving piece as the film reads it (lib/show-movement.ts). */
type Mover = {
  kind: Move["kind"];
  input: { dispose(): void };
  frames: AsyncGenerator<WrappedCanvas, void, unknown>;
  /** Where the piece starts in the clip, and how many seconds it plays. */
  from: number;
  length: number;
  /** The frame shown now, and the one read ahead of it. */
  frame: HTMLCanvasElement | OffscreenCanvas | null;
  next: WrappedCanvas | null;
  done: boolean;
};

/**
 * Makes the video frame by frame on `canvas` and packs it as MP4: into the file `handle` when there
 * is one, else in memory (returned as a link to download). Frames are drawn again only when something
 * in them moves. Throws Stopped when `stopped()` says so.
 */
async function renderVideo(job: {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  handle: FileSystemFileHandle | null;
  file: string;
  slides: PlayerSlide[];
  seconds: number;
  texts: Texts;
  look: Look;
  fonts: Fonts;
  stopped: () => boolean;
  progress: (part: number, share: number, left: number | null) => void;
}): Promise<{ size: number; url: string | null; name: string }> {
  const { canvas, context, handle, slides, texts, look, fonts } = job;
  const { parts, total } = videoParts(slides.length, job.seconds, {
    opening: openingOf({ title: texts.title, words: texts.words, photo: !!texts.photo }),
    words: !!texts.words,
    endCard: look.endCard,
  });
  let lock: WakeLockSentinel | null = null;
  let opening: ImageBitmap | null = null;
  const bitmaps = new Map<number, Promise<ImageBitmap | null>>();
  const ready = new Map<number, ImageBitmap | null>();
  // Moving slides (lib/show-movement.ts): each one's piece is read frame by frame as the film reaches it.
  const movers = new Map<number, Promise<Mover | null>>();
  const moved = new Map<number, Mover | null>();
  let output: { cancel(): Promise<void> } | null = null;
  try {
    lock = "wakeLock" in navigator ? await navigator.wakeLock.request("screen").catch(() => null) : null;
    await document.fonts.ready;
    opening = await openingPhoto(texts.photo);
    const { Output, Mp4OutputFormat, StreamTarget, BufferTarget, CanvasSource, Quality, Input, UrlSource, CanvasSink, ALL_FORMATS } =
      await import("mediabunny");
    let size = 0;
    let memory: InstanceType<typeof BufferTarget> | null = null;
    let target: InstanceType<typeof StreamTarget> | InstanceType<typeof BufferTarget>;
    if (handle) {
      const out = await handle.createWritable();
      const writable = new WritableStream<StreamTargetChunk>({
        write: (chunk) => {
          size = Math.max(size, chunk.position + chunk.data.byteLength);
          return out.write({ type: "write", position: chunk.position, data: chunk.data });
        },
        close: () => out.close(),
        abort: (reason) => out.abort(reason),
      });
      target = new StreamTarget(writable, { chunked: true });
    } else {
      memory = new BufferTarget();
      target = memory;
    }
    const made = new Output({ format: new Mp4OutputFormat({ fastStart: handle ? false : "in-memory" }), target });
    output = made;
    const source = new CanvasSource(canvas, {
      codec: "avc",
      quality: new Quality({ bitrate: VIDEO.bitrate, bitrateMode: "variable" }),
      keyFrameInterval: VIDEO.keyFrames,
    });
    made.addVideoTrack(source, { frameRate: VIDEO.fps });
    await made.start();

    const photoAt = (part: TimedPart): number | null =>
      part.kind === "slide" && slides[part.index].kind === "photo" && slides[part.index].src ? part.index : null;
    const load = (index: number) => {
      let promise = bitmaps.get(index);
      if (!promise) {
        promise = fetch(slides[index].src!)
          .then((response) => (response.ok ? response.blob() : Promise.reject(new Error(String(response.status)))))
          .then((blob) => createImageBitmap(blob))
          .catch(() => null);
        bitmaps.set(index, promise);
      }
      return promise;
    };
    // A slide's moving piece, opened when the film comes near it; null when it cannot be read here
    // (the slide then stands still, as in the player).
    const startMove = async (move: Move): Promise<Mover | null> => {
      let input: InstanceType<typeof Input> | null = null;
      try {
        input = new Input({ source: new UrlSource(new URL(move.src, window.location.href)), formats: ALL_FORMATS });
        const track = await input.getPrimaryVideoTrack();
        if (!track || !(await track.canDecode())) throw new Error("no video");
        const first = await track.getFirstTimestamp();
        const end = await track.computeDuration();
        const length = movingFor(move, job.seconds, end - first);
        if (length <= 0) throw new Error("too short");
        const scale = Math.min(1, W / track.displayWidth, H / track.displayHeight);
        const sink = new CanvasSink(track, {
          width: Math.max(2, Math.round(track.displayWidth * scale)),
          height: Math.max(2, Math.round(track.displayHeight * scale)),
          fit: "contain",
        });
        const from = first + move.from;
        return { kind: move.kind, input, frames: sink.canvases(from, from + length), from, length, frame: null, next: null, done: false };
      } catch {
        input?.dispose();
        return null;
      }
    };
    const openMover = (index: number) => {
      let promise = movers.get(index);
      if (!promise) {
        const move = slides[index].move;
        promise = move ? startMove(move) : Promise.resolve(null);
        movers.set(index, promise);
      }
      return promise;
    };
    // The frame of the piece at this moment of its slide; the last one stays once the piece ends.
    const advance = async (mover: Mover, local: number) => {
      const until = mover.from + Math.min(local, mover.length);
      try {
        while (!mover.done) {
          if (!mover.next) {
            const step = await mover.frames.next();
            if (step.done) {
              mover.done = true;
              mover.input.dispose();
              break;
            }
            mover.next = step.value;
          }
          if (mover.frame && mover.next.timestamp > until) break;
          mover.frame = mover.next.canvas;
          mover.next = null;
        }
      } catch {
        mover.done = true;
        mover.input.dispose();
      }
    };
    const letGo = (index: number) => {
      const mover = moved.get(index);
      // Opened ahead and never reached: let go as it arrives.
      if (!moved.has(index)) void movers.get(index)?.then((late) => late?.input.dispose());
      if (mover && !mover.done) {
        mover.done = true;
        void mover.frames.return(undefined).catch(() => undefined);
        mover.input.dispose();
      }
      moved.delete(index);
      movers.delete(index);
    };
    // Still moving (or a Live photo settling back) at this moment of its slide.
    const movingAt = (k: number | null, time: number) => {
      const index = k === null ? null : photoAt(parts[k]);
      const mover = index === null ? null : moved.get(index);
      return !!mover && time - parts[k!].start < mover.length + MOVE.settle + 1 / VIDEO.fps;
    };

    const drawPart = (part: TimedPart, time: number, alpha: number) => {
      // Photos are made smaller with the browser's best filter: the default leaves rough edges.
      context.imageSmoothingQuality = "high";
      context.globalAlpha = alpha;
      context.fillStyle = BACKGROUND;
      context.fillRect(0, 0, W, H);
      if (part.kind === "title") drawTitle(context, fonts, texts, opening, look.motion ? motionAt(part, time) : null);
      else if (part.kind === "end") drawEnd(context, fonts, texts);
      else {
        const slide = slides[part.index];
        if (slide.kind === "story") drawStory(context, fonts, slide);
        else {
          const bitmap = ready.get(part.index);
          const mover = moved.get(part.index);
          const local = time - part.start;
          // A slide that moves stands still afterwards, without the slow zoom (as in the player).
          const zoom = look.motion && !slide.move ? motionAt(part, time) : null;
          // A Live photo's clip over its photo, then settling back into it; a video stays on its last frame.
          const settle = mover ? Math.min(1, Math.max(0, (local - mover.length) / MOVE.settle)) : 1;
          if (bitmap && !(mover?.frame && mover.kind === "video")) {
            const box = photoBox(bitmap, { width: W, height: H }, zoom);
            context.drawImage(bitmap, box.x, box.y, box.w, box.h);
          }
          if (mover?.frame && (mover.kind === "video" || settle < 1)) {
            const frame = mover.frame;
            const box = photoBox(frame, { width: W, height: H }, null);
            context.fillStyle = BACKGROUND;
            context.globalAlpha = alpha * (mover.kind === "video" ? 1 : 1 - settle);
            if (mover.kind === "video" || !bitmap) context.fillRect(0, 0, W, H);
            context.drawImage(frame, box.x, box.y, box.w, box.h);
            context.globalAlpha = alpha;
          }
          if (look.showWords || look.showDates) drawCaption(context, fonts, slide, look);
        }
      }
      context.globalAlpha = 1;
    };

    const frames = frameCount(total);
    const began = performance.now();
    const left = (n: number) => (n > frames * 0.02 ? Math.round((((performance.now() - began) / n) * (frames - n)) / 60000) : null);
    let drawn = -1;
    let lastPart = -1;
    for (let n = 0; n < frames; n++) {
      if (job.stopped()) throw new Stopped();
      const time = n / VIDEO.fps;
      const at = frameAt(parts, time);
      const current = parts[at.current];
      if (at.current !== lastPart) {
        lastPart = at.current;
        // This photo and the ones just after it are fetched ahead; photos already shown are let go.
        for (let k = at.current; k <= at.current + 3 && k < parts.length; k++) {
          const index = photoAt(parts[k]);
          if (index !== null) void load(index);
        }
        const now = current.kind === "slide" ? current.index : current.kind === "end" ? slides.length : 0;
        for (const [index, bitmap] of ready) {
          if (index < now - 1) {
            bitmap?.close();
            ready.delete(index);
            bitmaps.delete(index);
          }
        }
        for (const index of [...movers.keys()]) if (index < now - 1) letGo(index);
        // The next moving piece is opened a little ahead, so its first frame is there when it comes.
        for (let k = at.current; k <= at.current + 1 && k < parts.length; k++) {
          const index = photoAt(parts[k]);
          if (index !== null && slides[index].move) void openMover(index);
        }
        job.progress(Math.min(slides.length, Math.max(1, at.current)), n / frames, left(n));
      } else if (n % (VIDEO.fps * 5) === 0) job.progress(Math.min(slides.length, Math.max(1, at.current)), n / frames, left(n));
      for (const k of [at.previous, at.current]) {
        const index = k === null ? null : photoAt(parts[k]);
        if (index !== null && !ready.has(index)) ready.set(index, await load(index));
        if (index !== null && slides[index].move) {
          if (!moved.has(index)) moved.set(index, await openMover(index));
          const mover = moved.get(index);
          if (mover) await advance(mover, time - parts[k!].start);
        }
      }
      // A frame is drawn again only when something in it moves; otherwise the same picture is kept.
      // The opening photo alone grows like a slide (drawTitle).
      const opens = current.kind === "title" && opening !== null && !texts.title && !texts.words;
      const zooms = look.motion && (opens || (photoAt(current) !== null && !slides[photoAt(current)!].move));
      const still = at.previous === null && drawn === at.current && !zooms && !movingAt(at.current, time);
      if (!still) {
        if (at.previous !== null) {
          drawPart(parts[at.previous], time, 1);
          drawPart(current, time, at.fade * at.fade * (3 - 2 * at.fade));
        } else drawPart(current, time, 1);
        drawn = at.previous === null ? at.current : -1;
      }
      await source.add(time, 1 / VIDEO.fps);
    }
    source.close();
    await made.finalize();
    output = null;
    if (memory?.buffer) {
      const blob = new Blob([memory.buffer], { type: "video/mp4" });
      return { size: blob.size, url: URL.createObjectURL(blob), name: job.file };
    }
    return { size, url: null, name: handle?.name ?? job.file };
  } catch (error) {
    // Stopped or broken off: the file is let go unfinished.
    await output?.cancel().catch(() => undefined);
    throw error;
  } finally {
    for (const bitmap of ready.values()) bitmap?.close();
    for (const mover of moved.values()) {
      if (mover && !mover.done) {
        void mover.frames.return(undefined).catch(() => undefined);
        mover.input.dispose();
      }
    }
    // Pieces still opening when the film stopped are let go as they arrive.
    for (const [index, promise] of movers) if (!moved.has(index)) void promise.then((mover) => mover?.input.dispose());
    opening?.close();
    void lock?.release().catch(() => undefined);
  }
}

/**
 * A slideshow made into an MP4 file in the browser (WebCodecs, packed by mediabunny), from the
 * same slides the player shows: a title card, the slides with a soft fade between them and the
 * slow zoom if chosen (each photo grows from its top edge, so no head at the top is cut), a
 * closing card. In Chrome or Edge on a computer it is written straight into a file the person
 * picks, so even an hour fits; elsewhere it is built in memory and downloaded at the end.
 */
export function ShowVideo({
  lang,
  title,
  name,
  span,
  seconds,
  showWords,
  showDates,
  motion,
  endCard = true,
  slides,
  opening = { words: null, photo: null },
}: {
  lang: Lang;
  title: string;
  name: string;
  span: string | null;
  seconds: number;
  showWords: boolean;
  showDates: boolean;
  motion: boolean;
  /** The closing card (the name and "with love") at the end; false: the video ends with the last slide. */
  endCard?: boolean;
  slides: PlayerSlide[];
  /** The opening card's own words and photo (lib/player-slides.ts, showOpening). */
  opening?: { words: string | null; photo: string | null };
}) {
  const t = MESSAGES[lang];
  const v = t.shows.videoPage;
  const canvas = useRef<HTMLCanvasElement>(null);
  const stop = useRef(false);
  const [support, setSupport] = useState<Support>("checking");
  const [phase, setPhase] = useState<Phase>({ kind: "ready" });
  const own = ownTitle(title);
  const kind = openingOf({ title: own, words: opening.words, photo: !!opening.photo });
  const { total } = videoParts(slides.length, seconds, { opening: kind, words: !!opening.words, endCard });
  const rtl = t.dir === "rtl";
  const texts: Texts = { name, title: own, span, end: t.shows.end, words: opening.words, photo: opening.photo, rtl };
  // The first look: the opening card, or the first photo when there is no opening card.
  const firstLook = kind === "none" ? (slides.find((slide) => slide.kind === "photo" && slide.src)?.src ?? null) : opening.photo;

  const fonts = (): Fonts => ({
    body: getComputedStyle(document.body).fontFamily || "sans-serif",
    display: getComputedStyle(document.querySelector(".font-display") ?? document.body).fontFamily || "sans-serif",
  });

  // Whether this browser can make the video, and where it can put it.
  useEffect(() => {
    let live = true;
    void (async () => {
      let can = false;
      if (typeof VideoEncoder !== "undefined") {
        const { canEncodeVideo } = await import("mediabunny");
        can = await canEncodeVideo("avc", { width: W, height: H }).catch(() => false);
      }
      if (live) setSupport(!can ? "none" : "showSaveFilePicker" in window ? "file" : "memory");
    })();
    return () => {
      live = false;
    };
  }, []);

  // The opening card as a first look at the video (the first photo when it has none).
  useEffect(() => {
    let live = true;
    void Promise.all([document.fonts.ready, openingPhoto(firstLook)]).then(([, photo]) => {
      const context = canvas.current?.getContext("2d");
      if (!live || !context) {
        photo?.close();
        return;
      }
      context.imageSmoothingQuality = "high";
      context.fillStyle = BACKGROUND;
      context.fillRect(0, 0, W, H);
      if (kind === "none") {
        if (photo) {
          const box = photoBox(photo, { width: W, height: H }, null);
          context.drawImage(photo, box.x, box.y, box.w, box.h);
        }
      } else drawTitle(context, fonts(), { name, title: own, span, end: "", words: opening.words, photo: opening.photo, rtl }, photo);
      photo?.close();
    });
    return () => {
      live = false;
    };
  }, [name, own, span, opening.words, opening.photo, rtl, kind, firstLook]);

  // Leaving the page while it is being made would lose it: the browser asks first.
  useEffect(() => {
    if (phase.kind !== "making") return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [phase.kind]);

  // A video kept in memory is let go when the page closes.
  const doneUrl = phase.kind === "done" ? phase.url : null;
  useEffect(() => () => {
    if (doneUrl) URL.revokeObjectURL(doneUrl);
  }, [doneUrl]);

  async function make() {
    const target = canvas.current;
    const context = target?.getContext("2d");
    if (!target || !context || support === "checking" || support === "none") return;
    const file = fileName([title], "mp4");
    // The file is picked first, while the click still counts as the person's own.
    let handle: FileSystemFileHandle | null = null;
    if (support === "file") {
      try {
        handle = await (window as unknown as { showSaveFilePicker: SavePicker }).showSaveFilePicker({
          suggestedName: file,
          types: [{ description: "MP4", accept: { "video/mp4": [".mp4"] } }],
        });
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        handle = null;
      }
    }
    stop.current = false;
    setPhase({ kind: "making", part: 0, share: 0, left: null });
    try {
      const made = await renderVideo({
        canvas: target,
        context,
        handle,
        file,
        slides,
        seconds,
        texts,
        look: { showWords, showDates, motion, endCard },
        fonts: fonts(),
        stopped: () => stop.current,
        progress: (part, share, left) => setPhase({ kind: "making", part, share, left }),
      });
      setPhase({ kind: "done", ...made });
    } catch (error) {
      setPhase({ kind: error instanceof Stopped ? "stopped" : "failed" });
    }
  }

  const megabytes = (bytes: number) =>
    bytes >= 1e9
      ? `${new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(bytes / 1e9)} GB`
      : `${new Intl.NumberFormat(lang, { maximumFractionDigits: 0 }).format(Math.max(1, bytes / 1e6))} MB`;

  if (slides.length === 0) return <p className="rounded-[20px] bg-card p-6 text-soft ring-1 ring-line">{v.empty}</p>;

  return (
    <div className="space-y-6">
      <canvas ref={canvas} width={W} height={H} className="aspect-video w-full rounded-[20px] bg-[#0b0b0c] ring-1 ring-line" aria-hidden="true" />
      <p className="text-sm text-soft">
        {t.shows.slides(slides.length)} · {t.shows.length(total)} · {t.shows.seconds(seconds)}
      </p>

      {support === "none" && <p className="rounded-[20px] bg-card p-5 ring-1 ring-line">{v.noSupport}</p>}

      {(support === "file" || support === "memory") && phase.kind !== "making" && (
        <div className="space-y-3">
          {phase.kind === "done" && (
            <p className="text-lg font-medium" aria-live="polite">
              {v.done(megabytes(phase.size))}
            </p>
          )}
          {phase.kind === "stopped" && <p aria-live="polite">{v.stopped}</p>}
          {phase.kind === "failed" && (
            <p className="text-red-600" aria-live="polite">
              {v.failed}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            {phase.kind === "done" && phase.url && (
              <a href={phase.url} download={phase.name} className="btn-primary rounded-full px-6 py-2.5 font-medium">
                {v.download}
              </a>
            )}
            <button
              type="button"
              onClick={() => void make()}
              className={phase.kind === "done" && phase.url ? "rounded-full px-6 py-2.5 font-medium ring-1 ring-line hover:ring-ink/40" : "btn-primary rounded-full px-6 py-2.5 font-medium"}
            >
              {phase.kind === "ready" ? v.start : v.again}
            </button>
          </div>
          {phase.kind === "ready" && <p className="text-sm text-soft">{v.keepOpen}</p>}
          {support === "memory" && phase.kind === "ready" && <p className="text-sm text-soft">{v.inMemory}</p>}
        </div>
      )}

      {phase.kind === "making" && (
        <div className="space-y-3" aria-live="polite">
          <div className="h-2 overflow-hidden rounded-full bg-raised" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(phase.share * 100)}>
            <div className="h-full rounded-full bg-ink transition-[width] duration-500" style={{ width: `${Math.max(1, phase.share * 100)}%` }} />
          </div>
          <p className="flex flex-wrap gap-x-3 text-sm">
            <span className="font-medium">{v.making(phase.part, slides.length)}</span>
            {phase.left !== null && <span className="text-soft">{v.left(phase.left)}</span>}
          </p>
          <p className="text-sm text-soft">{v.keepOpen}</p>
          <button
            type="button"
            onClick={() => {
              stop.current = true;
            }}
            className="rounded-full px-5 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/40"
          >
            {v.stop}
          </button>
        </div>
      )}

      {phase.kind === "done" && <p className="max-w-2xl text-sm text-soft">{v.send}</p>}
    </div>
  );
}
