import { NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { currentMember } from "@/lib/auth";
import { isPublicDemo } from "@/lib/demo";
import { AUDIO_MAX_BYTES, isSafeMediaPath, saveLocal, storageMode, VIDEO_MAX_BYTES } from "@/lib/storage";
import { AUDIO_PATH, AUDIO_UPLOAD_TYPES } from "@/lib/audio";

const MAX_BYTES = 25 * 1024 * 1024;

/**
 * Online: gives the browser a short-lived permission to put one photo straight into the
 * private Blob store (so photos never pass through a server function). Only members, only
 * our own paths (m/<id>/full.jpg, and its high-quality copy for downloading m/<id>/best.jpg),
 * only images, a Live Photo's short clip (m/<id>/live.mov),
 * a video (m/<id>/video.mov, up to VIDEO_MAX_BYTES, sent in parts) and a recording
 * (m/<id>/audio.m4a and the like, lib/audio.ts).
 */
export async function POST(request: Request) {
  // The public demo takes no uploads (lib/demo.ts).
  if (isPublicDemo()) return NextResponse.json({ error: "Not available" }, { status: 403 });
  if (storageMode() !== "blob") return NextResponse.json({ error: "Not available" }, { status: 404 });
  const body = (await request.json()) as HandleUploadBody;
  try {
    const result = await handleUpload({
      request,
      body,
      onBeforeGenerateToken: async (pathname) => {
        const viewer = await currentMember();
        if (!viewer) throw new Error("Not signed in.");
        if (!isSafeMediaPath(pathname)) throw new Error("Bad path.");
        if (AUDIO_PATH.test(pathname)) {
          return { allowedContentTypes: AUDIO_UPLOAD_TYPES, maximumSizeInBytes: AUDIO_MAX_BYTES, addRandomSuffix: false, allowOverwrite: false };
        }
        return {
          allowedContentTypes: /\/(live|video)\.(mov|mp4)$/.test(pathname) ? ["video/quicktime", "video/mp4"] : ["image/jpeg", "image/webp", "image/png"],
          maximumSizeInBytes: /\/video\.(mov|mp4)$/.test(pathname) ? VIDEO_MAX_BYTES : MAX_BYTES,
          addRandomSuffix: false,
          allowOverwrite: false,
        };
      },
    });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Upload refused." }, { status: 400 });
  }
}

/** On your own computer: the photo is written to data/media. */
export async function PUT(request: Request) {
  if (isPublicDemo()) return NextResponse.json({ error: "Not available" }, { status: 403 });
  if (storageMode() !== "local") return NextResponse.json({ error: "Not available" }, { status: 404 });
  const viewer = await currentMember();
  if (!viewer) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const path = new URL(request.url).searchParams.get("path") ?? "";
  if (!isSafeMediaPath(path)) return NextResponse.json({ error: "Bad path." }, { status: 400 });
  const type = (request.headers.get("content-type") ?? "").split(";")[0].trim();
  const sound = AUDIO_PATH.test(path);
  const moving = /\/(live|video)\.(mov|mp4)$/.test(path);
  const allowed = sound ? AUDIO_UPLOAD_TYPES.includes(type) : moving ? /^video\/(quicktime|mp4)$/.test(type) : type.startsWith("image/");
  if (!allowed) return NextResponse.json({ error: "Only images." }, { status: 415 });
  const body = await request.arrayBuffer();
  const max = sound ? AUDIO_MAX_BYTES : /\/video\.(mov|mp4)$/.test(path) ? VIDEO_MAX_BYTES : MAX_BYTES;
  if (body.byteLength === 0 || body.byteLength > max) return NextResponse.json({ error: "Too large." }, { status: 413 });
  await saveLocal(path, body);
  return NextResponse.json({ ok: true });
}
