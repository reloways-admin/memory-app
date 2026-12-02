/**
 * Reads a ZIP file in the browser (a WhatsApp chat export) without loading it whole: only its list
 * of files, then only the files that are wanted. Stored files are a slice of the ZIP; compressed
 * ones are opened with the browser's own DecompressionStream. ZIP64 (over 4 GB) is understood.
 * No library: a family's chat stays on their device, and this reader stays small.
 */
export type ZipEntry = { name: string; method: number; compressedSize: number; size: number; offset: number };

async function view(file: Blob, start: number, end: number): Promise<DataView> {
  return new DataView(await file.slice(Math.max(0, start), end).arrayBuffer());
}

const EOCD = 0x06054b50;
const ZIP64_LOCATOR = 0x07064b50;
const ZIP64_EOCD = 0x06064b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

/** The files in a ZIP (folders left out), or null when it isn't one. */
export async function zipEntries(file: Blob): Promise<ZipEntry[] | null> {
  if (file.size < 22) return null;
  const tailLength = Math.min(file.size, 22 + 0xffff + 20);
  const tail = await view(file, file.size - tailLength, file.size);
  let eocd = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  let count = tail.getUint16(eocd + 10, true);
  let directorySize = tail.getUint32(eocd + 12, true);
  let directoryOffset = tail.getUint32(eocd + 16, true);
  if (count === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff) {
    const locator = eocd - 20;
    if (locator < 0 || tail.getUint32(locator, true) !== ZIP64_LOCATOR) return null;
    const at = Number(tail.getBigUint64(locator + 8, true));
    const record = await view(file, at, at + 56);
    if (record.getUint32(0, true) !== ZIP64_EOCD) return null;
    count = Number(record.getBigUint64(32, true));
    directorySize = Number(record.getBigUint64(40, true));
    directoryOffset = Number(record.getBigUint64(48, true));
  }
  const directory = await view(file, directoryOffset, directoryOffset + directorySize);
  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];
  let p = 0;
  for (let n = 0; n < count && p + 46 <= directory.byteLength; n++) {
    if (directory.getUint32(p, true) !== CENTRAL) break;
    const method = directory.getUint16(p + 10, true);
    let compressedSize = directory.getUint32(p + 20, true);
    let size = directory.getUint32(p + 24, true);
    const nameLength = directory.getUint16(p + 28, true);
    const extraLength = directory.getUint16(p + 30, true);
    const commentLength = directory.getUint16(p + 32, true);
    let offset = directory.getUint32(p + 42, true);
    const name = decoder.decode(new Uint8Array(directory.buffer, directory.byteOffset + p + 46, nameLength));
    // ZIP64: the real sizes and offset, in the order the fields are marked as too large.
    for (let e = p + 46 + nameLength, end = e + extraLength; e + 4 <= end; ) {
      const id = directory.getUint16(e, true);
      const length = directory.getUint16(e + 2, true);
      if (id === 0x0001) {
        let q = e + 4;
        if (size === 0xffffffff) {
          size = Number(directory.getBigUint64(q, true));
          q += 8;
        }
        if (compressedSize === 0xffffffff) {
          compressedSize = Number(directory.getBigUint64(q, true));
          q += 8;
        }
        if (offset === 0xffffffff) offset = Number(directory.getBigUint64(q, true));
      }
      e += 4 + length;
    }
    if (!name.endsWith("/")) entries.push({ name, method, compressedSize, size, offset });
    p += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** One file from the ZIP, as a Blob of the given type. */
export async function zipFile(file: Blob, entry: ZipEntry, type = ""): Promise<Blob> {
  const head = await view(file, entry.offset, entry.offset + 30);
  if (head.getUint32(0, true) !== LOCAL) throw new Error("zip: not a file entry");
  const start = entry.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
  const raw = file.slice(start, start + entry.compressedSize);
  if (entry.method === 0) return new Blob([raw], { type });
  if (entry.method === 8) {
    const stream = raw.stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Blob([await new Response(stream).arrayBuffer()], { type });
  }
  throw new Error("zip: unsupported compression");
}

/** The last part of a path inside the ZIP. */
export function baseName(path: string): string {
  return path.split("/").pop() ?? path;
}
