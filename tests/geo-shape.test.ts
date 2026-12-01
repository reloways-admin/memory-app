import { describe, expect, it } from "vitest";
import { mapsLink, osmParts, spotFromGeocoding, spotFromGooglePlace, spotFromNominatim, spotFromPhoton, spotLabel, spotSchema } from "@/lib/geo-shape";

describe("mapsLink", () => {
  it("opens Google Maps at the exact point, and at the place itself with its id", () => {
    expect(mapsLink(52.520008, 13.404954)).toBe("https://www.google.com/maps/search/?api=1&query=52.520008%2C13.404954");
    expect(mapsLink(52.52, 13.4, "ChIJabc")).toContain("&query_place_id=ChIJabc");
  });
});

describe("OpenStreetMap answers", () => {
  it("makes a short local address and finds the town", () => {
    expect(osmParts({ road: "Alte Schönhauser Straße", house_number: "12", suburb: "Mitte", city: "Berlin" })).toEqual({
      street: "Alte Schönhauser Straße 12",
      area: "Mitte",
      city: "Berlin",
    });
  });
  it("turns a reverse answer into a spot with its venue", () => {
    const spot = spotFromNominatim(
      { name: "Balloon Museum", display_name: "x", address: { road: "Alte Schönhauser Straße", house_number: "12", suburb: "Mitte", city: "Berlin", country: "Deutschland" } },
      52.5262,
      13.4078,
    );
    expect(spot).toMatchObject({ name: "Balloon Museum", address: "Alte Schönhauser Straße 12, Mitte, Berlin", city: "Berlin", source: "osm" });
    expect(spotLabel(spot!)).toBe("Balloon Museum · Alte Schönhauser Straße 12, Mitte, Berlin");
    expect(spotSchema.safeParse(spot).success).toBe(true);
  });
  it("turns a search result into a spot", () => {
    const spot = spotFromPhoton({
      geometry: { coordinates: [15.2859, 37.8514] },
      properties: { name: "Teatro Antico", street: "Via del Teatro Greco", city: "Taormina", country: "Italia", type: "house" },
    });
    expect(spot).toMatchObject({ name: "Teatro Antico", city: "Taormina", lat: 37.8514, lng: 15.2859 });
    expect(spot?.address).toBe("Via del Teatro Greco, Taormina, Italia");
  });
  it("takes a town chosen itself as the town, not the province around it", () => {
    const spot = spotFromPhoton({
      geometry: { coordinates: [15.285, 37.852] },
      properties: { name: "Taormina", osm_key: "place", osm_value: "town", county: "Messina", state: "Sizilien", country: "Italien", type: "city" },
    });
    expect(spot).toMatchObject({ name: null, city: "Taormina", address: "Taormina, Messina, Italien" });
  });
    it("gives nothing for an answer without a place", () => {
    expect(spotFromNominatim({ error: "Unable to geocode" }, 0, 0)).toBeNull();
  });
});

describe("Google answers", () => {
  it("takes the street address and the venue at the point", () => {
    const spot = spotFromGeocoding(
      {
        results: [
          { formatted_address: "Balloon Museum, Alte Schönhauser Str. 12, 10119 Berlin", place_id: "ChIJvenue", types: ["point_of_interest", "establishment"], address_components: [{ long_name: "Balloon Museum", types: ["point_of_interest", "establishment"] }] },
          { formatted_address: "Alte Schönhauser Str. 12, 10119 Berlin, Germany", place_id: "ChIJstreet", types: ["street_address"], address_components: [{ long_name: "Berlin", types: ["locality", "political"] }] },
        ],
      },
      52.5262,
      13.4078,
    );
    expect(spot).toMatchObject({ name: "Balloon Museum", address: "Alte Schönhauser Str. 12, 10119 Berlin, Germany", city: "Berlin", id: "ChIJvenue", source: "google" });
    expect(spot?.url).toContain("query_place_id=ChIJvenue");
  });
  it("takes a chosen place with its own Google Maps page", () => {
    const spot = spotFromGooglePlace({
      id: "ChIJplace",
      displayName: { text: "Tempelhofer Feld" },
      formattedAddress: "Tempelhofer Damm, 12101 Berlin, Germany",
      location: { latitude: 52.4733, longitude: 13.4015 },
      googleMapsUri: "https://maps.google.com/?cid=123",
      addressComponents: [{ longText: "Berlin", types: ["locality"] }],
    });
    expect(spot).toMatchObject({ name: "Tempelhofer Feld", city: "Berlin", url: "https://maps.google.com/?cid=123", id: "ChIJplace" });
  });
  it("never keeps a link that isn't Google Maps", () => {
    const spot = spotFromGooglePlace({ id: "ChIJplace", formattedAddress: "Somewhere", location: { latitude: 1, longitude: 2 }, googleMapsUri: "https://evil.example/" });
    expect(spot?.url.startsWith("https://www.google.com/maps/")).toBe(true);
  });
});

describe("the country of a spot", () => {
  it("is kept from every map service, as two capital letters", async () => {
    const { spotFromNominatim, spotFromPhoton, spotFromGeocoding, spotFromGooglePlace, countryCode } = await import("@/lib/geo-shape");
    expect(spotFromNominatim({ address: { road: "Via Roma", city: "Avola", country_code: "it" } }, 36.9, 15.1)?.country).toBe("IT");
    expect(spotFromPhoton({ geometry: { coordinates: [15.28, 37.85] }, properties: { name: "Teatro Antico", city: "Taormina", countrycode: "IT" } })?.country).toBe("IT");
    expect(
      spotFromGeocoding(
        { results: [{ formatted_address: "Avenida Estados Unidos, Maspalomas", types: ["street_address"], address_components: [{ long_name: "Spanien", short_name: "ES", types: ["country", "political"] }] }] },
        27.76,
        -15.58,
      )?.country,
    ).toBe("ES");
    expect(
      spotFromGooglePlace({ id: "abc", formattedAddress: "Warener Straße 7, Berlin", location: { latitude: 52.5, longitude: 13.5 }, addressComponents: [{ longText: "Deutschland", shortText: "DE", types: ["country"] }] })?.country,
    ).toBe("DE");
    expect(spotFromNominatim({ address: { road: "Somewhere" } }, 0, 0)?.country).toBeNull();
    expect(countryCode("deu")).toBeNull();
  });
});
