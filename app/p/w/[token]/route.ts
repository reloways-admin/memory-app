import { getDb } from "@/lib/db/client";
import { mailPhotoFile } from "@/lib/news";
import { readMedia } from "@/lib/storage";

/**
 * A small photo in the weekly email (lib/news.ts: mail photos). Email apps load images without
 * signing in, so each has an address nobody can guess, for 30 days. It opens only the photo's small
 * size, and only while the photo is shown and in the selection: hidden or taken out of it since,
 * it is not found (lib/news.ts mailPhotoFile). Any other address is not found. Kept out of search engines.
 */
export async function GET(_request: Request, { params }: RouteContext<"/p/w/[token]">) {
  const token = (await params).token.match(/^([A-Za-z0-9_-]{43})\.jpg$/)?.[1];
  if (!token) return new Response("Not found", { status: 404 });
  const file = await mailPhotoFile(await getDb(), token);
  const media = file ? await readMedia(file) : null;
  if (!media || media === "unsatisfiable") return new Response("Not found", { status: 404 });
  return new Response(media.body as BodyInit, {
    headers: {
      "Content-Type": media.type,
      "Cache-Control": "private, max-age=86400",
      "Content-Disposition": "inline",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
    },
  });
}
