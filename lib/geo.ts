import "server-only";
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { after } from "next/server";
import { getDb, type Db } from "@/lib/db/client";
import { geoCache, memories } from "@/lib/db/schema";
import { spotFromGeocoding, spotFromGooglePlace, spotFromNominatim, spotFromPhoton, spotSchema, type Spot } from "@/lib/geo-shape";

/**
 * Real places from a map service: the address at a photo's point, and a search for a place or an
 * address as someone types. With GOOGLE_MAPS_API_KEY set, Google (the same places as Google Maps,
 * each with its own page there); without it, OpenStreetMap (free, no key; every place still opens
 * on Google Maps at its exact point). Only a point or the typed words are sent, never a photo.
 * GEO_LOOKUP=off turns it all off.
 */

export type GeoProvider = "google" | "osm";

const AGENT = "memory-app (open source; https://github.com/reloways-admin/memory-app)";

export function geoProvider(): GeoProvider | null {
  if (process.env.GEO_LOOKUP === "off") return null;
  return process.env.GOOGLE_MAPS_API_KEY ? "google" : "osm";
}

function googleKey(): string {
  return process.env.GOOGLE_MAPS_API_KEY ?? "";
}

// OpenStreetMap's servers ask for at most one question a second.
let lastOsm = 0;
async function osmTurn() {
  const wait = lastOsm + 1100 - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastOsm = Date.now();
}

async function getJson(url: string, init: RequestInit = {}): Promise<unknown> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(8000), cache: "no-store" });
  if (!response.ok) throw new Error(`geo ${response.status}`);
  return response.json();
}

/**
 * The exact place at a point, kept once per spot (about 10 m) so a place photographed many times
 * is asked for only once. Null when nothing is found or the service can't be reached.
 */
export async function spotAt(db: Db, lat: number, lng: number): Promise<Spot | null> {
  const provider = geoProvider();
  if (!provider) return null;
  const key = `${provider}:${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = (await db.select().from(geoCache).where(eq(geoCache.key, key)).limit(1))[0];
  const kept = cached ? (spotSchema.safeParse(cached.spot).data ?? null) : null;
  // The cached spot's point is the first photo's; this photo keeps its own point and link. One kept
  // before countries were kept is asked again once, for its country.
  if (cached && (!kept || kept.country !== undefined)) return kept ? { ...kept, lat, lng } : null;
  let spot: Spot | null = null;
  try {
    if (provider === "google") {
      spot = spotFromGeocoding(await getJson(`https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${encodeURIComponent(googleKey())}`), lat, lng);
    } else {
      await osmTurn();
      spot = spotFromNominatim(
        await getJson(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${lat}&lon=${lng}`, { headers: { "User-Agent": AGENT } }),
        lat,
        lng,
      );
    }
  } catch (error) {
    console.error(`[geo] reverse: ${error instanceof Error ? error.message : "failed"}`);
    return kept ? { ...kept, lat, lng } : null;
  }
  if (kept && !spot) return { ...kept, lat, lng, country: null };
  await db.insert(geoCache).values({ key, spot }).onConflictDoUpdate({ target: geoCache.key, set: { spot } });
  return spot;
}

/**
 * The country at a spot's point, for a spot kept before countries were: the two letters, null when
 * the map service has none there, undefined when it can't be asked now (try again later).
 */
export async function countryAt(db: Db, lat: number, lng: number): Promise<string | null | undefined> {
  const found = await spotAt(db, lat, lng);
  return found ? found.country : undefined;
}

export type PlaceSuggestion = { id: string; main: string; secondary: string; spot: Spot | null };

/** Places and addresses for what someone is typing, in their language where the service has it. */
export async function searchPlaces(query: string, lang: string, session: string): Promise<{ provider: GeoProvider; items: PlaceSuggestion[] } | null> {
  const provider = geoProvider();
  const input = query.trim().slice(0, 120);
  if (!provider || input.length < 2) return null;
  if (provider === "google") {
    const answer = (await getJson("https://places.googleapis.com/v1/places:autocomplete", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": googleKey() },
      body: JSON.stringify({ input, languageCode: lang, sessionToken: session }),
    })) as { suggestions?: { placePrediction?: { placeId: string; text?: { text: string }; structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } } } }[] };
    const items = (answer.suggestions ?? []).flatMap((suggestion) => {
      const place = suggestion.placePrediction;
      if (!place?.placeId) return [];
      return [{ id: place.placeId, main: place.structuredFormat?.mainText?.text ?? place.text?.text ?? "", secondary: place.structuredFormat?.secondaryText?.text ?? "", spot: null }];
    });
    return { provider, items: items.slice(0, 6) };
  }
  const photonLang = ["de", "en", "fr", "it"].includes(lang) ? `&lang=${lang}` : "";
  const answer = (await getJson(`https://photon.komoot.io/api/?q=${encodeURIComponent(input)}&limit=6${photonLang}`, { headers: { "User-Agent": AGENT } })) as { features?: unknown[] };
  const items = (answer.features ?? []).flatMap((feature) => {
    const spot = spotFromPhoton(feature);
    if (!spot) return [];
    return [{ id: `osm:${spot.lat.toFixed(6)},${spot.lng.toFixed(6)}`, main: spot.name ?? spot.address.split(", ")[0], secondary: spot.name ? spot.address : spot.address.split(", ").slice(1).join(", "), spot }];
  });
  // The same place can come twice (as a building and as a venue in it): once is enough.
  const seen = new Set<string>();
  return { provider, items: items.filter((item) => !seen.has(item.id) && !!seen.add(item.id)) };
}

/** A chosen Google place in full (its address, point, town and page on Google Maps). */
export async function googlePlace(id: string, lang: string, session: string): Promise<Spot | null> {
  if (geoProvider() !== "google" || !/^[\w-]{10,300}$/.test(id)) return null;
  const answer = await getJson(`https://places.googleapis.com/v1/places/${encodeURIComponent(id)}?languageCode=${encodeURIComponent(lang)}&sessionToken=${encodeURIComponent(session)}`, {
    headers: { "X-Goog-Api-Key": googleKey(), "X-Goog-FieldMask": "id,displayName,formattedAddress,location,googleMapsUri,addressComponents" },
  });
  return spotFromGooglePlace(answer);
}

/**
 * After the answer has gone out: the exact address for memories that have the camera's point but no
 * spot yet (the ones just added, and a few older ones each time, so earlier photos get theirs too).
 * Failures only leave the spot empty; the next run tries again.
 */
export function spotsLater(ids: string[]): void {
  if (!geoProvider()) return;
  after(async () => {
    try {
      const db = await getDb();
      const waiting = and(isNull(memories.spot), isNotNull(memories.lat), isNotNull(memories.lng));
      const pick = { id: memories.id, lat: memories.lat, lng: memories.lng };
      // The ones just added first, then up to ten older ones.
      const fresh = ids.length ? await db.select(pick).from(memories).where(and(waiting, inArray(memories.id, ids))) : [];
      const older = await db.select(pick).from(memories).where(waiting).limit(fresh.length + 10);
      const rows = [...fresh, ...older.filter((row) => !ids.includes(row.id)).slice(0, 10)];
      for (const row of rows) {
        if (row.lat === null || row.lng === null) continue;
        const spot = await spotAt(db, row.lat, row.lng);
        if (spot) await db.update(memories).set({ spot }).where(and(eq(memories.id, row.id), isNull(memories.spot)));
      }
      // And the country for up to ten spots kept before countries were (to find trips abroad).
      const noCountry = await db
        .select({ id: memories.id, spot: memories.spot })
        .from(memories)
        .where(and(isNotNull(memories.spot), sql`${memories.spot} -> 'country' is null`))
        .limit(10);
      for (const row of noCountry) {
        if (!row.spot) continue;
        const country = await countryAt(db, row.spot.lat, row.spot.lng);
        if (country !== undefined) await db.update(memories).set({ spot: { ...row.spot, country } }).where(eq(memories.id, row.id));
      }
    } catch (error) {
      console.error(`[geo] later: ${error instanceof Error ? error.message : "failed"}`);
    }
  });
}
