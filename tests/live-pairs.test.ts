import { describe, expect, it } from "vitest";
import { CLIP_MAX_BYTES, clipTarget, pairClips } from "@/lib/import/live-pairs";

const file = (path: string, type = "", size = 2_000_000) => ({ path, file: { name: path.split("/").pop()!, type, size } });

describe("a Live Photo's clip next to its photo", () => {
  it("pairs a photo with the clip of the same name in the same folder", () => {
    const photo = file("Export/IMG_1234.HEIC", "image/heic");
    const clip = file("Export/IMG_1234.MOV", "video/quicktime");
    const other = file("Export/IMG_5678.JPG", "image/jpeg");
    const pairs = pairClips([photo, other], [photo, clip, other]);
    expect(pairs.get(photo)).toBe(clip);
    expect(pairs.has(other)).toBe(false);
  });

  it("knows a Google Photos download's .MP4, whatever the case of the name", () => {
    const photo = file("Takeout/img_0042.jpg", "image/jpeg");
    const clip = file("Takeout/IMG_0042.MP4");
    expect(pairClips([photo], [photo, clip]).get(photo)).toBe(clip);
  });

  it("leaves out a clip in another folder, and a long video", () => {
    const photo = file("a/IMG_1.JPG", "image/jpeg");
    expect(pairClips([photo], [photo, file("b/IMG_1.MOV")]).size).toBe(0);
    expect(pairClips([photo], [photo, file("a/IMG_1.MOV", "video/quicktime", CLIP_MAX_BYTES + 1)]).size).toBe(0);
  });

  it("keeps the clip as live.mov or live.mp4 next to the photo", () => {
    expect(clipTarget("abc12345", { name: "IMG_1.MOV", type: "" })).toEqual({ path: "m/abc12345/live.mov", type: "video/quicktime" });
    expect(clipTarget("abc12345", { name: "IMG_1.mp4", type: "video/mp4" })).toEqual({ path: "m/abc12345/live.mp4", type: "video/mp4" });
  });
});
