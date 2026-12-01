/**
 * Where photos brought in together were taken, before anyone sees them: what the AI is told about
 * each photo, and finding a suggested place among the places the family already has.
 * The AI's part is in lib/ai (suggestPlaces); this file has no AI and no database, so it is tested.
 */

export type PlaceNames = Partial<Record<"he" | "de" | "en", string>>;

export type KnownPlace = { name: string; names?: PlaceNames | null; lat?: number | null; lng?: number | null };

export type PlaceClue = {
  id: string;
  /** The camera's clock, "YYYY-MM-DD HH:MM", or a date the photo was given. */
  when: string | null;
  lat: number | null;
  lng: number | null;
  /** A photo of a photo: its camera location is where it was photographed again. */
  reprint: boolean;
  video: boolean;
  seen: string | null;
  looks: string | null;
  words: string;
  chat: string | null;
  /** The address at the camera's point, from a map service (lib/geo.ts), when there is one. */
  address?: string | null;
};

/** For comparing names: no case, no accents, single spaces. */
export function placeKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** The known place a name means: by its own name or by its name in any language. */
export function findPlace<T extends KnownPlace>(name: string, known: readonly T[]): T | null {
  const key = placeKey(name);
  if (!key) return null;
  return known.find((place) => placeKey(place.name) === key || Object.values(place.names ?? {}).some((other) => other && placeKey(other) === key)) ?? null;
}

function clip(text: string | null | undefined, max: number): string {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/** One photo as a line for the AI, with everything that can say where it was. */
export function clueLine(clue: PlaceClue): string {
  const parts = [`[${clue.id}] ${clue.when ?? "no date"}`];
  if (clue.reprint) parts.push("a photo of a printed photo: its camera location is not the memory's, use only what is seen");
  else if (clue.lat !== null && clue.lng !== null) parts.push(`location ${clue.lat.toFixed(5)},${clue.lng.toFixed(5)}`);
  else parts.push("no location");
  if (clue.address && !clue.reprint) parts.push(`address: ${clip(clue.address, 160)}`);
  if (clue.video) parts.push("video");
  if (clue.seen) parts.push(`seen in it: ${clip(clue.seen, 120)}`);
  if (clue.looks) parts.push(`looks like: ${clip(clue.looks, 200)}`);
  if (clue.words.trim()) parts.push(`words: ${clip(clue.words, 200)}`);
  if (clue.chat) parts.push(`chat: ${clip(clue.chat, 160)}`);
  return parts.join(" | ");
}

/** A known place as a line for the AI: its name, its other names, and where it is when known. */
export function knownLine(place: KnownPlace): string {
  const others = [...new Set(Object.values(place.names ?? {}).filter((other): other is string => !!other && other !== place.name))];
  const where = place.lat != null && place.lng != null ? ` (${place.lat.toFixed(3)},${place.lng.toFixed(3)})` : "";
  return `- ${place.name}${others.length ? ` / ${others.join(" / ")}` : ""}${where}`;
}

/** Photos in the order they were taken (undated ones last), so photos close in time sit together. */
export function byTime<T extends { when: string | null }>(clues: readonly T[]): T[] {
  return [...clues].sort((a, b) => (a.when === b.when ? 0 : a.when === null ? 1 : b.when === null ? -1 : a.when.localeCompare(b.when)));
}
