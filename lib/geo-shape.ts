import { z } from "zod";

/**
 * The exact place of one photo or memory: a venue or landmark when there is one, its address,
 * its town (for grouping it under a place), its point, and its page on Google Maps. Found from the
 * camera's location, or chosen in the place search. Kept with the photo and carried to its memory.
 * No AI and no network here: only the shape and turning a map service's answer into it (tested).
 */
export const spotSchema = z.object({
  name: z.string().max(200).nullable(),
  address: z.string().max(300),
  city: z.string().max(120).nullable(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  url: z.string().max(600).regex(/^https:\/\/(www\.)?(google\.[a-z.]+|maps\.google\.[a-z.]+|maps\.app\.goo\.gl)\//),
  source: z.enum(["google", "osm"]),
  id: z.string().max(300).nullable().optional(),
  /**
   * The country (two letters, "DE", "IT"), to tell trips abroad from home (lib/trips.ts). Missing on
   * spots found before it was kept: those get it later; null when the map service had none.
   */
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullable()
    .optional(),
});
export type Spot = z.infer<typeof spotSchema>;

/** Two letters as a country code ("de" → "DE"), or null. */
export function countryCode(value: unknown): string | null {
  return typeof value === "string" && /^[a-z]{2}$/i.test(value.trim()) ? value.trim().toUpperCase() : null;
}

/** A point on Google Maps; with Google's place id, that place's own page. */
export function mapsLink(lat: number, lng: number, placeId?: string | null): string {
  const query = `${lat.toFixed(6)},${lng.toFixed(6)}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}${placeId ? `&query_place_id=${encodeURIComponent(placeId)}` : ""}`;
}

/** The words shown for a spot: "Venue · address", or the address alone. */
export function spotLabel(spot: Pick<Spot, "name" | "address">): string {
  const address = spot.address.trim();
  const name = spot.name?.trim();
  if (!name) return address;
  return address.toLowerCase().startsWith(name.toLowerCase()) ? address : `${name} · ${address}`;
}

type OsmAddress = Partial<Record<string, string>>;

/** OpenStreetMap's (Nominatim, Photon) address parts as a short, local address, and its town. */
export function osmParts(address: OsmAddress): { street: string | null; area: string | null; city: string | null } {
  const road = address.road ?? address.pedestrian ?? address.footway ?? address.street ?? address.path ?? address.square ?? null;
  const street = road ? [road, address.house_number ?? address.housenumber].filter(Boolean).join(" ") : null;
  const city = address.city ?? address.town ?? address.village ?? address.municipality ?? address.hamlet ?? address.county ?? null;
  const area = address.suburb ?? address.city_district ?? address.district ?? address.neighbourhood ?? address.quarter ?? null;
  return { street, area: area && area !== city ? area : null, city };
}

/** A Nominatim reverse answer (format=jsonv2) as a spot. */
export function spotFromNominatim(answer: unknown, lat: number, lng: number): Spot | null {
  const data = z
    .object({ name: z.string().optional(), display_name: z.string().optional(), address: z.record(z.string(), z.string()).optional() })
    .safeParse(answer).data;
  if (!data) return null;
  const { street, area, city } = osmParts(data.address ?? {});
  const parts = [street, area, city].filter((part): part is string => !!part);
  const address = parts.length ? parts.join(", ") : (data.display_name ?? "").split(", ").slice(0, 3).join(", ");
  if (!address) return null;
  const name = data.name?.trim() && data.name.trim() !== street ? data.name.trim() : null;
  return { name, address, city, lat, lng, url: mapsLink(lat, lng), source: "osm", id: null, country: countryCode(data.address?.country_code) };
}

/** A Photon search result (GeoJSON feature) as a spot. */
export function spotFromPhoton(feature: unknown): Spot | null {
  const data = z
    .object({
      geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]) }),
      properties: z.record(z.string(), z.unknown()),
    })
    .safeParse(feature).data;
  if (!data) return null;
  const [lng, lat] = data.geometry.coordinates;
  const props = Object.fromEntries(Object.entries(data.properties).filter(([, value]) => typeof value === "string")) as OsmAddress;
  const parts0 = osmParts(props);
  const name = props.name?.trim() || null;
  // A town, city or village chosen itself is its own town (not the province around it).
  const isTown = props.osm_key === "place" && ["city", "town", "village", "hamlet", "municipality", "island"].includes(props.osm_value ?? "");
  const { street, area } = parts0;
  const city = isTown && name ? name : parts0.city;
  const parts = [street, area, isTown ? (props.county ?? props.state) : city, props.country].filter((part): part is string => !!part && part !== name);
  const address = isTown && name ? [name, ...parts].join(", ") : parts.join(", ") || name || "";
  if (!address) return null;
  return {
    name: name && name !== street && !isTown ? name : null,
    address,
    city,
    lat,
    lng,
    url: mapsLink(lat, lng),
    source: "osm",
    id: null,
    country: countryCode(props.countrycode),
  };
}

type GoogleComponent = { long_name?: string; longText?: string; short_name?: string; shortText?: string; types?: string[] };

function googleCountry(components: GoogleComponent[] | undefined): string | null {
  const hit = components?.find((component) => component.types?.includes("country"));
  return countryCode(hit?.short_name ?? hit?.shortText);
}

function googleCity(components: GoogleComponent[] | undefined): string | null {
  const find = (type: string) => components?.find((component) => component.types?.includes(type));
  const hit = find("locality") ?? find("postal_town") ?? find("administrative_area_level_3") ?? find("administrative_area_level_2");
  return hit?.long_name ?? hit?.longText ?? null;
}

/** A Google Geocoding reverse answer as a spot: the street address, and a venue when one is at the point. */
export function spotFromGeocoding(answer: unknown, lat: number, lng: number): Spot | null {
  const data = z
    .object({
      results: z.array(
        z.object({
          formatted_address: z.string(),
          place_id: z.string().optional(),
          types: z.array(z.string()).optional(),
          address_components: z.array(z.object({ long_name: z.string(), short_name: z.string().optional(), types: z.array(z.string()) })).optional(),
        }),
      ),
    })
    .safeParse(answer).data;
  const results = data?.results ?? [];
  const best = results.find((result) => result.types?.some((type) => type === "street_address" || type === "premise")) ?? results[0];
  if (!best) return null;
  const venue = results.find((result) => result.types?.some((type) => type === "point_of_interest" || type === "establishment"));
  const venueName = venue?.address_components?.find((part) => part.types.some((type) => type === "point_of_interest" || type === "establishment"))?.long_name ?? null;
  return {
    name: venueName,
    address: best.formatted_address,
    city: googleCity(best.address_components),
    lat,
    lng,
    url: mapsLink(lat, lng, (venue ?? best).place_id),
    source: "google",
    id: (venue ?? best).place_id ?? null,
    country: googleCountry(best.address_components) ?? googleCountry(results.flatMap((result) => result.address_components ?? [])),
  };
}

/** A Google Places (New) place, as from Place Details, as a spot. */
export function spotFromGooglePlace(place: unknown): Spot | null {
  const data = z
    .object({
      id: z.string(),
      displayName: z.object({ text: z.string() }).optional(),
      formattedAddress: z.string().optional(),
      location: z.object({ latitude: z.number(), longitude: z.number() }),
      googleMapsUri: z.string().optional(),
      addressComponents: z.array(z.object({ longText: z.string(), shortText: z.string().optional(), types: z.array(z.string()) })).optional(),
    })
    .safeParse(place).data;
  if (!data) return null;
  const { latitude: lat, longitude: lng } = data.location;
  const name = data.displayName?.text?.trim() || null;
  const address = data.formattedAddress?.trim() || name || "";
  if (!address) return null;
  const url = data.googleMapsUri && /^https:\/\/(www\.)?(google\.[a-z.]+|maps\.google\.[a-z.]+|maps\.app\.goo\.gl)\//.test(data.googleMapsUri) ? data.googleMapsUri : mapsLink(lat, lng, data.id);
  return {
    name: name && !address.startsWith(name) ? name : null,
    address,
    city: googleCity(data.addressComponents),
    lat,
    lng,
    url,
    source: "google",
    id: data.id,
    country: googleCountry(data.addressComponents),
  };
}
