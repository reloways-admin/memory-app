/**
 * A slideshow as a video file (components/shows/ShowVideo.tsx): its parts in time and what each
 * frame shows. A title card, the slides, a closing card, as in the player (ShowPlayer.tsx); each
 * part fades in over the one before it. Photos are always shown whole, so no head is ever cut.
 */

export const VIDEO = {
  width: 1920,
  height: 1080,
  fps: 25,
  /** Seconds a part takes to fade in over the one before it. */
  fade: 1,
  /** Seconds of the title card and of the closing card. */
  title: 4,
  end: 5,
  /** Seconds of the title card when it has words of its own to read. */
  opening: 8,
  /** Bits per second: about 0.9 GB for an hour. Photos that stand still look sharp at this. */
  bitrate: 2_000_000,
  /** A key frame every few seconds, so a player can jump anywhere. */
  keyFrames: 5,
} as const;

export type Part = { kind: "title" } | { kind: "slide"; index: number } | { kind: "end" };
export type TimedPart = Part & { start: number; length: number };

/**
 * What the opening card holds. Only what was written for it: a title card when the slideshow has a
 * title or words of its own (with the name and the years, and the main photo beside them when
 * chosen); the main photo alone when nothing was written; no opening card when there is neither.
 */
export type Opening = "card" | "photo" | "none";
export function openingOf(opening: { title: string | null; words: string | null; photo: boolean }): Opening {
  if (opening.title || opening.words) return "card";
  return opening.photo ? "photo" : "none";
}

/**
 * The parts in order, each with its start and length in seconds, and the length of the whole video.
 * Without an opening card (`open` false) it starts with the first slide.
 */
export function videoParts(slides: number, seconds: number, words = false, open = true): { parts: TimedPart[]; total: number } {
  const list: TimedPart[] = [
    ...(open ? [{ kind: "title" as const, start: 0, length: words ? VIDEO.opening : VIDEO.title }] : []),
    ...Array.from({ length: slides }, (_, index) => ({ kind: "slide" as const, index, start: 0, length: seconds })),
    { kind: "end", start: 0, length: VIDEO.end },
  ];
  let at = 0;
  for (const part of list) {
    part.start = at;
    at += part.length;
  }
  return { parts: list, total: at };
}

/** How many frames the whole video has. */
export function frameCount(total: number): number {
  return Math.round(total * VIDEO.fps);
}

/**
 * What shows at a moment: the part (its place in the list) and, while it is fading in, the part
 * before it, with how far the fade has gone (0 to 1; 1 when it is not fading).
 */
export function frameAt(parts: TimedPart[], time: number): { current: number; previous: number | null; fade: number } {
  let low = 0;
  let high = parts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (parts[middle].start <= time) low = middle;
    else high = middle - 1;
  }
  const offset = time - parts[low].start;
  if (low > 0 && offset < VIDEO.fade) return { current: low, previous: low - 1, fade: offset / VIDEO.fade };
  return { current: low, previous: null, fade: 1 };
}

/** How far a part's slow zoom has gone at a moment: 0 to 1 over its own length and the fade after it, slowing at the end. */
export function motionAt(part: TimedPart, time: number): number {
  const p = Math.min(1, Math.max(0, (time - part.start) / (part.length + VIDEO.fade)));
  return 1 - (1 - p) * (1 - p);
}

/**
 * Where a photo goes in the frame. Whole, never cut, on the dark background. With the slow zoom
 * (`motion`, 0 to 1; null without it) every other photo grows from 92% to its full size and the
 * others shrink back, drifting a little inside the free margin; it never leaves the frame.
 */
export function photoBox(
  photo: { width: number; height: number },
  frame: { width: number; height: number },
  motion: number | null,
  n: number,
): { x: number; y: number; w: number; h: number } {
  const fit = Math.min(frame.width / photo.width, frame.height / photo.height);
  const scale = motion === null ? fit : fit * (n % 2 === 0 ? 0.92 + 0.08 * motion : 1 - 0.08 * motion);
  const w = photo.width * scale;
  const h = photo.height * scale;
  const freeX = (frame.width - w) / 2;
  const freeY = (frame.height - h) / 2;
  const [sideX, sideY] = [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ][n % 4];
  const drift = motion === null ? 0 : (motion - 0.5) * 0.6;
  return { x: freeX + sideX * freeX * drift, y: freeY + sideY * freeY * drift, w, h };
}

/**
 * Words broken into lines no wider than `width` (as `measure` measures them), at most `lines` of
 * them; the last one ends with "…" when something is left out.
 */
export function wrapLines(text: string, width: number, lines: number, measure: (line: string) => number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const out: string[] = [];
  let line = "";
  let rest = 0;
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (!line || measure(next) <= width) {
      line = next;
      continue;
    }
    out.push(line);
    line = words[i];
    if (out.length === lines) {
      rest = words.length - i;
      line = "";
      break;
    }
  }
  if (line) out.push(line);
  if (rest > 0 && out.length) {
    let last = out[out.length - 1];
    while (last.includes(" ") && measure(`${last}…`) > width) last = last.slice(0, last.lastIndexOf(" "));
    out[out.length - 1] = `${last}…`;
  }
  return out;
}

/** Whether words read right to left (Hebrew or Arabic letters in them). */
export function readsRtl(text: string): boolean {
  return /[֐-ࣿ]/.test(text);
}

/** How many photos to add so a slideshow runs `minutes`, at `seconds` a slide, with `have` already in it; at most `max` slides in all. */
export function fillCount(minutes: number, seconds: number, have: number, max = 500): number {
  return Math.max(0, Math.min(max - have, Math.ceil((minutes * 60) / seconds) - have));
}

/** A length as a clock: "9:05", "1:02:09". */
export function clock(seconds: number): string {
  const all = Math.max(0, Math.round(seconds));
  const h = Math.floor(all / 3600);
  const m = Math.floor((all % 3600) / 60);
  const s = String(all % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
