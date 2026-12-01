/**
 * A Live Photo, brought in from a folder (an export from the Photos app, or a Google Photos
 * download), is two files with one name: the photo and a few moving seconds (IMG_1234.HEIC and
 * IMG_1234.MOV, or .JPG and .MP4). The clip is kept next to its photo and played on a long press.
 * A video without a photo of its name comes in as a memory of its own (videoTarget).
 */
export const CLIP_MAX_BYTES = 15 * 1024 * 1024;

/** The biggest video file kept as a memory of its own: a few minutes from a phone. */
export const VIDEO_MAX_BYTES = 2 * 1024 * 1024 * 1024;

type Named = { path: string; file: { name: string; type: string; size: number } };

export function isClipFile(file: { name: string; type: string }): boolean {
  return /^video\/(quicktime|mp4)$/.test(file.type) || /\.(mov|mp4|m4v)$/i.test(file.name);
}

/** The path without its ending, as one name for the photo and its clip. */
function stem(path: string): string {
  return path.replace(/\.[^./]+$/, "").toLowerCase();
}

/** Each photo with the clip of the same name in the same folder, when there is one and it is short enough. */
export function pairClips<T extends Named>(photos: T[], all: T[]): Map<T, T> {
  const clips = new Map<string, T>();
  for (const item of all) {
    if (isClipFile(item.file) && item.file.size > 0 && item.file.size <= CLIP_MAX_BYTES) clips.set(stem(item.path), item);
  }
  const pairs = new Map<T, T>();
  for (const photo of photos) {
    const clip = clips.get(stem(photo.path));
    if (clip) pairs.set(photo, clip);
  }
  return pairs;
}

/** Where the clip is kept and how it is sent: m/<id>/live.mov (QuickTime) or live.mp4. */
export function clipTarget(id: string, file: { name: string; type: string }): { path: string; type: string } {
  const mp4 = file.type === "video/mp4" || /\.mp4$/i.test(file.name);
  return mp4 ? { path: `m/${id}/live.mp4`, type: "video/mp4" } : { path: `m/${id}/live.mov`, type: "video/quicktime" };
}

/** Where a video of its own is kept: m/<id>/video.mov (QuickTime) or video.mp4. */
export function videoTarget(id: string, file: { name: string; type: string }): { path: string; type: string } {
  const mp4 = file.type === "video/mp4" || /\.(mp4|m4v)$/i.test(file.name);
  return mp4 ? { path: `m/${id}/video.mp4`, type: "video/mp4" } : { path: `m/${id}/video.mov`, type: "video/quicktime" };
}
