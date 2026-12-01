/**
 * When a video was recorded, from the file itself: an iPhone's .MOV and most .MP4 files keep it in
 * the "mvhd" box inside "moov", as seconds since 1904 (UTC). Only the box headers and the "moov"
 * box are read, never the whole video. Null when there is no such date or it cannot be right.
 */
export type Reader = (start: number, length: number) => Promise<Uint8Array>;

const SINCE_1904 = 2_082_844_800;

function ascii(bytes: Uint8Array, from: number): string {
  return String.fromCharCode(bytes[from], bytes[from + 1], bytes[from + 2], bytes[from + 3]);
}

export async function videoRecordedAt(read: Reader, size: number): Promise<Date | null> {
  let offset = 0;
  for (let i = 0; i < 64 && offset + 8 <= size; i++) {
    const head = await read(offset, 16);
    if (head.length < 8) return null;
    const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
    let boxSize = view.getUint32(0);
    let header = 8;
    if (boxSize === 1 && head.length >= 16) {
      boxSize = Number(view.getBigUint64(8));
      header = 16;
    } else if (boxSize === 0) {
      boxSize = size - offset;
    }
    if (boxSize < header) return null;
    if (ascii(head, 4) === "moov") return movieTime(await read(offset + header, Math.min(boxSize - header, 16 * 1024 * 1024)));
    offset += boxSize;
  }
  return null;
}

function movieTime(moov: Uint8Array): Date | null {
  const view = new DataView(moov.buffer, moov.byteOffset, moov.byteLength);
  for (let p = 0; p + 20 <= moov.length; ) {
    const size = view.getUint32(p);
    if (ascii(moov, p + 4) === "mvhd") {
      const version = moov[p + 8];
      const seconds = version === 1 ? Number(view.getBigUint64(p + 12)) : view.getUint32(p + 12);
      if (!seconds) return null;
      const ms = (seconds - SINCE_1904) * 1000;
      return ms > Date.UTC(1980, 0, 1) && ms < Date.now() + 86_400_000 ? new Date(ms) : null;
    }
    if (size < 8) return null;
    p += size;
  }
  return null;
}
