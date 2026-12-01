import { dhashFromGrey, gridGrey } from "./phash";

/**
 * A photo's fingerprints, from its small copy, in the browser (see lib/import/phash.ts):
 * `hash`, the same in every browser (each grid cell averaged here, from the picture's own pixels),
 * and `legacy`, the way fingerprints were made before (the browser shrinking it to 9×8), only to
 * recognise photos brought in before the change.
 */
export async function fingerprints(image: Blob): Promise<{ hash: string | null; legacy: string | null }> {
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(image);
    return { hash: gridHash(bitmap), legacy: shrunkHash(bitmap) };
  } catch {
    return { hash: null, legacy: null };
  } finally {
    bitmap?.close();
  }
}

/**
 * A video's fingerprint from the file itself (its size and first 4 MB), 16 hex digits like a photo's:
 * the same file gives the same one in every browser, whatever frame each browser shows. Only the
 * very same video matches; near-identical photos are a matter for the picture fingerprints.
 */
export async function fileFingerprint(file: Blob): Promise<string | null> {
  try {
    const head = new Uint8Array(await file.slice(0, 4 * 1024 * 1024).arrayBuffer());
    const size = new TextEncoder().encode(`:${file.size}`);
    const data = new Uint8Array(head.length + size.length);
    data.set(head);
    data.set(size, head.length);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
    return [...digest.slice(0, 8)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

/** The fingerprint that is stored with a photo (the same in every browser). */
export async function fingerprint(image: Blob): Promise<string | null> {
  return (await fingerprints(image)).hash;
}

function gridHash(bitmap: ImageBitmap): string | null {
  // The small copies are 640 px at most; anything larger is brought down first.
  const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(9, Math.round(bitmap.width * scale));
  const height = Math.max(8, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(bitmap, 0, 0, width, height);
  return dhashFromGrey(gridGrey(context.getImageData(0, 0, width, height).data, width, height));
}

function shrunkHash(bitmap: ImageBitmap): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = 9;
  canvas.height = 8;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, 9, 8);
  const { data } = context.getImageData(0, 0, 9, 8);
  const grey = new Array<number>(72);
  for (let i = 0; i < 72; i++) grey[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  return dhashFromGrey(grey);
}

/** A file with the path it had in a dragged or chosen folder ("" when it was picked alone). */
export type PickedFile = { file: File; path: string };

/** Every file in what was dropped: single files, and whole folders read all the way down. */
export async function filesFromDrop(items: DataTransferItemList): Promise<PickedFile[]> {
  const entries = Array.from(items)
    .map((item) => (typeof item.webkitGetAsEntry === "function" ? item.webkitGetAsEntry() : null))
    .filter((entry): entry is FileSystemEntry => !!entry);
  const out: PickedFile[] = [];
  const walk = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
      out.push({ file, path: prefix + file.name });
      return;
    }
    if (!entry.isDirectory) return;
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // A folder is read in pages until a page comes back empty.
    for (;;) {
      const page = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
      if (page.length === 0) break;
      for (const child of page) await walk(child, `${prefix}${entry.name}/`);
    }
  };
  for (const entry of entries) await walk(entry, "");
  return out;
}

/** Files from a file input (a folder input gives each one its path inside the folder). */
export function filesFromInput(list: FileList | null): PickedFile[] {
  return Array.from(list ?? []).map((file) => ({ file, path: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name }));
}

export function isPhotoFile(file: File): boolean {
  return /^image\//.test(file.type) || /\.(jpe?g|png|webp|heic|heif|gif)$/i.test(file.name);
}
