import "server-only";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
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

/** A stored path: "m/<id>/<name>.jpg" (or a Live Photo's "live.mov"), nothing else (no "..", no other folders). */
const SAFE_PATH = /^m\/[a-z0-9]{8,20}\/[a-z0-9-]{1,40}\.(jpg|jpeg|webp|png|mov|mp4)$/;

/** A Live Photo's clip next to its photo: "m/<id>/live.mov" or "m/<id>/live.mp4". */
export function isClipPath(value: string, id: string): boolean {
  return isSafeMediaPath(value) && (value === `m/${id}/live.mov` || value === `m/${id}/live.mp4`);
}

export function isSafeMediaPath(value: string): boolean {
  return SAFE_PATH.test(value);
}

export function contentTypeFor(file: string): string {
  if (file.endsWith(".mov")) return "video/quicktime";
  if (file.endsWith(".mp4")) return "video/mp4";
  if (file.endsWith(".webp")) return "image/webp";
  if (file.endsWith(".png")) return "image/png";
  return "image/jpeg";
}

export async function saveLocal(file: string, body: ArrayBuffer): Promise<void> {
  if (!isSafeMediaPath(file)) throw new Error("Bad media path.");
  const target = path.join(LOCAL_ROOT, file);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, Buffer.from(body));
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

/** The bytes of a stored photo, or null. */
export async function readMedia(file: string): Promise<{ body: ReadableStream | Buffer; type: string } | null> {
  if (!isSafeMediaPath(file)) return null;
  if (storageMode() === "blob") {
    const { get } = await import("@vercel/blob");
    const result = await get(file, { access: "private" });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    return { body: result.stream, type: result.blob.contentType ?? contentTypeFor(file) };
  }
  try {
    const target = path.join(LOCAL_ROOT, file);
    await stat(target);
    return { body: await readFile(target), type: contentTypeFor(file) };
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
