import "server-only";
import { mkdir, open, readFile, rm, stat, writeFile } from "node:fs/promises";
import { partOf } from "@/lib/byte-range";
import { AUDIO_PATH, audioTypeOf } from "@/lib/audio";
import path from "node:path";

/**
 * Where photos live. Online: a private Vercel Blob store (BLOB_READ_WRITE_TOKEN), uploaded
 * straight from the browser (app/api/upload). On your own computer: data/media. Either way a
 * photo is only ever served through app/media/[...path], which checks the viewer first.
 */
export type StorageMode = "blob" | "local";

export function storageMode(): StorageMode {
  if (process.env.BLOB_READ_WRITE_TOKEN) return "blob";
  if (process.env.VERCEL) throw new Error("BLOB_READ_WRITE_TOKEN is not set. On Vercel the app needs a Blob store (see README).");
  return "local";
}

// MEDIA_DIR lets the demo keep its pictures apart (npm run demo: data/demo/media).
const LOCAL_ROOT = process.env.MEDIA_DIR ? path.resolve(process.env.MEDIA_DIR) : path.join(process.cwd(), "data", "media");

/** A stored path: "m/<id>/<name>.jpg" (or a Live Photo's "live.mov", a recording's "audio.m4a"), nothing else (no "..", no other folders). */
const SAFE_PATH = /^m\/[a-z0-9]{8,20}\/[a-z0-9-]{1,40}\.(jpg|jpeg|webp|png|mov|mp4|m4a|mp3|wav|ogg|opus|webm|aac)$/;

/** A Live Photo's clip next to its photo: "m/<id>/live.mov" or "m/<id>/live.mp4". */
export function isClipPath(value: string, id: string): boolean {
  return isSafeMediaPath(value) && (value === `m/${id}/live.mov` || value === `m/${id}/live.mp4`);
}

/** A photo's high-quality copy for downloading, next to it: "m/<id>/best.jpg". */
export function isBestPath(value: string, id: string): boolean {
  return isSafeMediaPath(value) && value === `m/${id}/best.jpg`;
}

/** A video kept here: "m/<id>/video.mov" or "m/<id>/video.mp4". */
export function isVideoPath(value: string, id: string): boolean {
  return isSafeMediaPath(value) && (value === `m/${id}/video.mov` || value === `m/${id}/video.mp4`);
}

/** A recording kept here: "m/<id>/audio.<ext>" (lib/audio.ts). */
export function isAudioPath(value: string, id: string): boolean {
  return isSafeMediaPath(value) && value.startsWith(`m/${id}/`) && AUDIO_PATH.test(value);
}

export { VIDEO_MAX_BYTES } from "@/lib/import/live-pairs";
export { AUDIO_MAX_BYTES } from "@/lib/audio";

export function isSafeMediaPath(value: string): boolean {
  return SAFE_PATH.test(value);
}

export function contentTypeFor(file: string): string {
  const audio = AUDIO_PATH.test(file) ? audioTypeOf(file) : null;
  if (audio) return audio;
  if (file.endsWith(".mov")) return "video/quicktime";
  if (file.endsWith(".mp4")) return "video/mp4";
  if (file.endsWith(".webp")) return "image/webp";
  if (file.endsWith(".png")) return "image/png";
  return "image/jpeg";
}

/**
 * Writes a file to data/media. `exclusive`: only a new file, never over one that is there (a
 * browser's upload, app/api/upload: it throws with code EEXIST). Without it the file is replaced,
 * as the demo's own files are on purpose (lib/demo-seed.ts).
 */
export async function saveLocal(file: string, body: ArrayBuffer, options: { exclusive?: boolean } = {}): Promise<void> {
  if (!isSafeMediaPath(file)) throw new Error("Bad media path.");
  const target = path.join(LOCAL_ROOT, file);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, Buffer.from(body), options.exclusive ? { flag: "wx" } : undefined);
}

/** Stores a photo from the server side (the Google album import): Blob online, data/media locally. */
export async function saveMedia(file: string, body: ArrayBuffer, type = "image/jpeg"): Promise<void> {
  if (!isSafeMediaPath(file)) throw new Error("Bad media path.");
  if (storageMode() === "blob") {
    const { put } = await import("@vercel/blob");
    await put(file, Buffer.from(body), { access: "private", contentType: type, addRandomSuffix: false });
    return;
  }
  await saveLocal(file, body);
}

export type Media = {
  body: ReadableStream | Buffer;
  type: string;
  /** For a part of the file (a video played or sought): "bytes 0-8388607/52428800". */
  range?: string;
  length?: number;
};

/**
 * The bytes of a stored file, or null; with `range` ("bytes=0-8388607", lib/byte-range.ts) only
 * that part, so a video plays and seeks without the whole file passing at once (Safari asks for
 * parts and plays nothing otherwise). "unsatisfiable": the part lies beyond the end.
 */
export async function readMedia(file: string, range?: string): Promise<Media | "unsatisfiable" | null> {
  if (!isSafeMediaPath(file)) return null;
  if (storageMode() === "blob") {
    const { get } = await import("@vercel/blob");
    let result;
    try {
      result = await get(file, { access: "private", ...(range ? { headers: { range } } : {}) });
    } catch (error) {
      if (range && error instanceof Error && /\b416\b/.test(error.message)) return "unsatisfiable";
      throw error;
    }
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    const contentRange = range ? result.headers.get("content-range") : null;
    const length = Number(result.headers.get("content-length")) || undefined;
    return { body: result.stream, type: result.blob.contentType ?? contentTypeFor(file), ...(contentRange ? { range: contentRange, length } : { length }) };
  }
  try {
    const target = path.join(LOCAL_ROOT, file);
    const { size } = await stat(target);
    const part = range ? partOf(range, size) : null;
    if (part === "unsatisfiable") return "unsatisfiable";
    if (part) {
      const handle = await open(target, "r");
      try {
        const buffer = Buffer.alloc(part.end - part.start + 1);
        await handle.read(buffer, 0, buffer.length, part.start);
        return { body: buffer, type: contentTypeFor(file), range: `bytes ${part.start}-${part.end}/${size}`, length: buffer.length };
      } finally {
        await handle.close();
      }
    }
    return { body: await readFile(target), type: contentTypeFor(file), length: size };
  } catch {
    return null;
  }
}

/** Removes a memory's files (both sizes). Missing files are fine. */
export async function deleteMedia(files: (string | null)[]): Promise<void> {
  const paths = files.filter((file): file is string => !!file && isSafeMediaPath(file));
  if (paths.length === 0) return;
  if (storageMode() === "blob") {
    const { del } = await import("@vercel/blob");
    await del(paths);
    return;
  }
  await Promise.all(paths.map((file) => rm(path.join(LOCAL_ROOT, file), { force: true })));
}
