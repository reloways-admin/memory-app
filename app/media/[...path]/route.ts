import { currentMember } from "@/lib/auth";
import { readMedia } from "@/lib/storage";

/**
 * Every photo passes here: only a signed-in member gets it. The files never change once
 * stored (a new photo gets a new address), so the browser may keep them for a year.
 */
export async function GET(_request: Request, { params }: RouteContext<"/media/[...path]">) {
  const viewer = await currentMember();
  if (!viewer) return new Response("Not found", { status: 404 });
  const file = (await params).path.join("/");
  const media = await readMedia(file);
  if (!media) return new Response("Not found", { status: 404 });
  return new Response(media.body as BodyInit, {
    headers: {
      "Content-Type": media.type,
      "Cache-Control": "private, max-age=31536000, immutable",
      "Content-Disposition": "inline",
    },
  });
}
