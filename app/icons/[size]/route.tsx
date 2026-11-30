import { ImageResponse } from "next/og";
import { IconArt } from "@/lib/icon-art";

/** The install icons for Android: /icons/192, /icons/512 and /icons/maskable (room for the round crop). */
export async function GET(_request: Request, { params }: RouteContext<"/icons/[size]">) {
  const { size } = await params;
  if (size === "maskable") return new ImageResponse(<IconArt size={512} padded />, { width: 512, height: 512 });
  const px = size === "192" ? 192 : size === "512" ? 512 : null;
  if (!px) return new Response("Not found", { status: 404 });
  return new ImageResponse(<IconArt size={px} />, { width: px, height: px });
}
