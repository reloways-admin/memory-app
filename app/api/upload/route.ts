import { NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { currentMember } from "@/lib/auth";
import { isSafeMediaPath, saveLocal, storageMode } from "@/lib/storage";

const MAX_BYTES = 25 * 1024 * 1024;

/**
 * Online: gives the browser a short-lived permission to put one photo straight into the
 * private Blob store (so photos never pass through a server function). Only members, only
 * our own paths (m/<id>/full.jpg), only images and a Live Photo's short clip (m/<id>/live.mov).
 */
export async function POST(request: Request) {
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
        return {
          allowedContentTypes: /\/live\.(mov|mp4)$/.test(pathname) ? ["video/quicktime", "video/mp4"] : ["image/jpeg", "image/webp", "image/png"],
          maximumSizeInBytes: MAX_BYTES,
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
  if (storageMode() !== "local") return NextResponse.json({ error: "Not available" }, { status: 404 });
  const viewer = await currentMember();
  if (!viewer) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const path = new URL(request.url).searchParams.get("path") ?? "";
  if (!isSafeMediaPath(path)) return NextResponse.json({ error: "Bad path." }, { status: 400 });
  const type = request.headers.get("content-type") ?? "";
  const clip = /\/live\.(mov|mp4)$/.test(path);
  if (clip ? !/^video\/(quicktime|mp4)$/.test(type) : !type.startsWith("image/")) return NextResponse.json({ error: "Only images." }, { status: 415 });
  const body = await request.arrayBuffer();
  if (body.byteLength === 0 || body.byteLength > MAX_BYTES) return NextResponse.json({ error: "Too large." }, { status: 413 });
  await saveLocal(path, body);
  return NextResponse.json({ ok: true });
}
