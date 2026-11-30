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
