import { currentMember } from "@/lib/auth";
import { isPublicDemo } from "@/lib/demo";
import { boundedRange } from "@/lib/byte-range";
import { getDb } from "@/lib/db/client";
import { mayOpen } from "@/lib/media-access";
import { isSafeMediaPath, readMedia } from "@/lib/storage";

/**
 * Every photo, video and recording passes here: only a signed-in member gets it, and only what they
 * may see (lib/media-access.ts: a photo kept out of the selection or hidden from the family is not
 * found for whoever may not see it, even with its address). The files never change once
 * stored (a new photo gets a new address), so the browser may keep them for a year. A video is
 * sent in parts as the browser asks for them (lib/byte-range.ts), so it starts at once and seeks.
 */
export async function GET(request: Request, { params }: RouteContext<"/media/[...path]">) {
  const viewer = await currentMember();
  if (!viewer) return new Response("Not found", { status: 404 });
  const file = (await params).path.join("/");
  if (!isSafeMediaPath(file) || !(await mayOpen(await getDb(), viewer, file))) return new Response("Not found", { status: 404 });
  // Videos and recordings are sent in parts: Safari plays neither without them.
  const range = /\.(mov|mp4|m4a|mp3|wav|ogg|opus|webm|aac)$/.test(file) ? boundedRange(request.headers.get("range")) : null;
  const media = await readMedia(file, range ?? undefined);
  if (media === "unsatisfiable") return new Response(null, { status: 416, headers: { "Content-Range": "bytes */*" } });
  if (!media) return new Response("Not found", { status: 404 });
  const headers: Record<string, string> = {
    "Content-Type": media.type,
    // In the public demo one device may switch between who it is (lib/demo.ts): each look asks again.
    "Cache-Control": isPublicDemo() ? "private, no-cache" : "private, max-age=31536000, immutable",
    "Content-Disposition": "inline",
    "Accept-Ranges": "bytes",
  };
  if (media.length) headers["Content-Length"] = String(media.length);
  if (media.range) headers["Content-Range"] = media.range;
  return new Response(media.body as BodyInit, { status: media.range ? 206 : 200, headers });
}
