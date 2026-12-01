/**
 * Parts of a file for a video (app/media): a browser asks for "bytes=0-" or "bytes=1000-"; each
 * answer is at most CHUNK long, so no single answer carries a whole video, and the browser asks
 * for the next part as it plays. One range only; anything else is answered with the whole file.
 */
export const CHUNK = 8 * 1024 * 1024;

/** The asked part, held to CHUNK, as a header to pass on ("bytes=0-8388607"), or null for none. */
export function boundedRange(header: string | null | undefined): string | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec((header ?? "").trim());
  if (!match || (match[1] === "" && match[2] === "")) return null;
  if (match[1] === "") return `bytes=-${Math.min(Number(match[2]), CHUNK)}`;
  const start = Number(match[1]);
  const end = match[2] === "" ? start + CHUNK - 1 : Math.min(Number(match[2]), start + CHUNK - 1);
  return end < start ? null : `bytes=${start}-${end}`;
}

/** A bounded range against a file of `size` bytes: the first and last byte, or beyond its end. */
export function partOf(range: string, size: number): { start: number; end: number } | "unsatisfiable" | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match) return null;
  if (match[1] === "") {
    const last = Math.min(Number(match[2]), size);
    return last === 0 ? "unsatisfiable" : { start: size - last, end: size - 1 };
  }
  const start = Number(match[1]);
  if (start >= size) return "unsatisfiable";
  return { start, end: Math.min(match[2] === "" ? size - 1 : Number(match[2]), size - 1) };
}
