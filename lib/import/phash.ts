/**
 * A photo's fingerprint (a "difference hash", 64 bits as 16 hex digits): the same photo, saved
 * again by a chat app or resized, keeps nearly the same fingerprint. Made in the browser from a
 * 9×8 grey copy (lib/import/phash-browser.ts); compared here.
 */
export const DUPLICATE_DISTANCE = 5;

/** From 72 grey values (9 per row, 8 rows): each bit says whether a pixel is brighter than the next. */
export function dhashFromGrey(grey: ArrayLike<number>): string {
  let hex = "";
  for (let row = 0; row < 8; row++) {
    let byte = 0;
    for (let col = 0; col < 8; col++) {
      byte = (byte << 1) | (grey[row * 9 + col] > grey[row * 9 + col + 1] ? 1 : 0);
    }
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * The 72 grey values of a picture's 9×8 grid, each the average of every pixel in its cell, from the
 * picture's own pixels (RGBA, row by row). Computed here rather than by letting the browser shrink
 * the picture to 9×8: each browser shrinks differently (Safari barely averages), so the same photo
 * got a different fingerprint in Safari and in Chrome, and a photo brought in twice wasn't noticed.
 */
export function gridGrey(rgba: ArrayLike<number>, width: number, height: number): number[] {
  const sums = new Array<number>(72).fill(0);
  const counts = new Array<number>(72).fill(0);
  for (let y = 0; y < height; y++) {
    const row = Math.min(7, Math.floor((y * 8) / height));
    for (let x = 0; x < width; x++) {
      const cell = row * 9 + Math.min(8, Math.floor((x * 9) / width));
      const i = (y * width + x) * 4;
      sums[cell] += 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
      counts[cell]++;
    }
  }
  return sums.map((sum, cell) => (counts[cell] ? sum / counts[cell] : 0));
}

/** How many of the 64 bits differ. */
export function hashDistance(a: string, b: string): number {
  if (a.length !== 16 || b.length !== 16) return 64;
  let distance = 0;
  for (let i = 0; i < 16; i += 4) {
    let x = parseInt(a.slice(i, i + 4), 16) ^ parseInt(b.slice(i, i + 4), 16);
    while (x) {
      distance += x & 1;
      x >>>= 1;
    }
  }
  return distance;
}

export function isDuplicate(hash: string, known: readonly string[]): boolean {
  return known.some((other) => hashDistance(hash, other) <= DUPLICATE_DISTANCE);
}

/** A flat or almost flat picture (all white, all black) says nothing: never call it a duplicate. */
export function isMeaningful(hash: string): boolean {
  return hash !== "0000000000000000" && hash !== "ffffffffffffffff";
}
