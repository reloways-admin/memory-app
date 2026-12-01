import { getDb } from "@/lib/db/client";
import { getSettings } from "@/lib/memories";
import { readMedia } from "@/lib/storage";

/**
 * The one photo that opens without signing in: the photo chosen for invitation and sign-in emails
 * (settings.invitePhoto), at an address nobody can guess. Any other address, or an older photo
 * after another was chosen, is not found. Kept out of search engines.
 */
export async function GET(_request: Request, { params }: RouteContext<"/p/[file]">) {
  const id = (await params).file.match(/^([a-z0-9]{8,20})\.jpg$/)?.[1];
  if (!id) return new Response("Not found", { status: 404 });
  const path = `m/${id}/invite.jpg`;
  const settings = await getSettings(await getDb());
  if (settings?.invitePhoto !== path) return new Response("Not found", { status: 404 });
  const media = await readMedia(path);
  if (!media || media === "unsatisfiable") return new Response("Not found", { status: 404 });
  return new Response(media.body as BodyInit, {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=86400",
      "Content-Disposition": "inline",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
