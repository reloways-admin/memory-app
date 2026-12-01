import { NextResponse } from "next/server";
import { currentMember } from "@/lib/auth";
import { geoProvider, googlePlace, searchPlaces } from "@/lib/geo";

/**
 * The place search behind the place box (components/SpotPicker.tsx), for members only:
 * ?q=… returns real places and addresses (Google, or OpenStreetMap without a key);
 * ?id=… returns a chosen Google place in full. The key never reaches the browser.
 */
export async function GET(request: Request) {
  const viewer = await currentMember();
  if (!viewer) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const lang = /^(he|de|en)$/.test(params.get("lang") ?? "") ? params.get("lang")! : "en";
  const session = (params.get("session") ?? "").replace(/[^\w-]/g, "").slice(0, 64);
  try {
    const id = params.get("id");
    if (id) {
      const spot = await googlePlace(id, lang, session);
      return spot ? NextResponse.json({ spot }) : NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const found = await searchPlaces(params.get("q") ?? "", lang, session);
    return NextResponse.json(found ?? { provider: geoProvider(), items: [] });
  } catch (error) {
    console.error(`[geo] search: ${error instanceof Error ? error.message : "failed"}`);
    return NextResponse.json({ error: "The place search can't be reached right now." }, { status: 502 });
  }
}
