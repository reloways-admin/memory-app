/**
 * A link that opens Google Maps: at the camera's or the place's point when there is one, else by
 * the place's name. No key and no cost; the place goes to Google only when someone taps the link.
 */
export function googleMapsUrl({ lat, lng, name }: { lat: number | null; lng: number | null; name: string }): string {
  const query = lat !== null && lng !== null ? `${lat.toFixed(6)},${lng.toFixed(6)}` : name;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
