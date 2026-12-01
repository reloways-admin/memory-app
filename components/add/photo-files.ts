/**
 * Getting a photo ready in the browser, before anything is sent: the camera's date and place
 * (EXIF), and two JPEG sizes. The original never leaves the device; only these two are stored.
 */
export const FULL_SIZE = 2048;
export const THUMB_SIZE = 640;

export type PreparedPhoto = {
  full: Blob;
  thumb: Blob;
  width: number;
  height: number;
  /** The camera's clock as "YYYY-MM-DDTHH:MM:SS" (no time zone), or null. */
  takenAt: string | null;
  lat: number | null;
  lng: number | null;
};

function pad(n: number) {
  return String(n).padStart(2, "0");
}

/** A camera date (read as local time) back to its own wall-clock text. */
export function cameraClock(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

async function readCamera(file: File): Promise<{ takenAt: string | null; lat: number | null; lng: number | null }> {
  try {
    const exifr = (await import("exifr")).default;
    const data = (await exifr.parse(file, {
      tiff: true,
      exif: true,
      gps: true,
      xmp: false,
      icc: false,
      iptc: false,
      jfif: false,
      ihdr: false,
    })) as Record<string, unknown> | undefined;
    if (!data) return { takenAt: null, lat: null, lng: null };
    const when = [data.DateTimeOriginal, data.CreateDate, data.DateTimeDigitized].find(
      (value): value is Date => value instanceof Date && !Number.isNaN(value.getTime()),
    );
    const year = when?.getFullYear() ?? 0;
    const lat = typeof data.latitude === "number" && Number.isFinite(data.latitude) ? data.latitude : null;
    const lng = typeof data.longitude === "number" && Number.isFinite(data.longitude) ? data.longitude : null;
    return {
      // A camera with an unset clock writes 1970 or 2000-01-01; a date after today is wrong too.
      takenAt: when && year > 1900 && when.getTime() <= Date.now() + 86_400_000 ? cameraClock(when) : null,
      lat: lat !== null && lng !== null && !(lat === 0 && lng === 0) ? lat : null,
      lng: lat !== null && lng !== null && !(lat === 0 && lng === 0) ? lng : null,
    };
  } catch {
    return { takenAt: null, lat: null, lng: null };
  }
}

export function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("encode"))), "image/jpeg", quality),
  );
}

export function draw(bitmap: ImageBitmap, max: number): HTMLCanvasElement {
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas");
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Throws when the browser can't open the file (e.g. HEIC outside Safari). */
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  const camera = await readCamera(file);
  // "from-image" turns the photo the way the camera held it.
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const fullCanvas = draw(bitmap, FULL_SIZE);
    const full = await toJpeg(fullCanvas, 0.85);
    const thumb = await toJpeg(draw(bitmap, THUMB_SIZE), 0.8);
    return { full, thumb, width: fullCanvas.width, height: fullCanvas.height, ...camera };
  } finally {
    bitmap.close();
  }
}

export type PreparedVideo = PreparedPhoto & {
  duration: number;
  /** The very first frame, small: every browser shows the same one, so it makes the fingerprint. */
  first: Blob | null;
};

function waitFor(video: HTMLVideoElement, event: "loadeddata" | "seeked", ms = 20_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => done(new Error("timeout")), ms);
    const ok = () => done();
    const fail = () => done(new Error("video"));
    function done(error?: Error) {
      window.clearTimeout(timer);
      video.removeEventListener(event, ok);
      video.removeEventListener("error", fail);
      if (error) reject(error);
      else resolve();
    }
    video.addEventListener(event, ok, { once: true });
    video.addEventListener("error", fail, { once: true });
  });
}

/**
 * A video brought in as a memory of its own: a frame a little way in becomes its photo (both
 * sizes, as for a photo), with its length and the day it was recorded (lib/import/video-date.ts).
 * The video itself is kept as it came. Throws when the browser cannot open it.
 */
export async function prepareVideo(file: File): Promise<PreparedVideo> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  try {
    const loaded = waitFor(video, "loadeddata");
    video.src = url;
    await loaded;
    // The first frame, before seeking: browsers can land on different frames when they seek.
    let first: Blob | null = null;
    if (video.videoWidth && video.videoHeight) {
      const opening = await createImageBitmap(video).catch(() => null);
      if (opening) {
        try {
          first = await toJpeg(draw(opening, THUMB_SIZE), 0.8);
        } finally {
          opening.close();
        }
      }
    }
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const at = Math.min(1, duration / 3);
    if (at > 0) {
      const seeked = waitFor(video, "seeked");
      video.currentTime = at;
      await seeked;
    }
    if (!video.videoWidth || !video.videoHeight) throw new Error("frame");
    const bitmap = await createImageBitmap(video);
    try {
      const fullCanvas = draw(bitmap, FULL_SIZE);
      const full = await toJpeg(fullCanvas, 0.85);
      const thumb = await toJpeg(draw(bitmap, THUMB_SIZE), 0.8);
      const { videoRecordedAt } = await import("@/lib/import/video-date");
      const when = await videoRecordedAt(async (start, length) => new Uint8Array(await file.slice(start, start + length).arrayBuffer()), file.size).catch(() => null);
      return { full, thumb, width: fullCanvas.width, height: fullCanvas.height, takenAt: when ? cameraClock(when) : null, lat: null, lng: null, duration, first };
    } finally {
      bitmap.close();
    }
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < buffer.length; i += 0x8000) {
    binary += String.fromCharCode(...buffer.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** Sends one file to the store: Vercel Blob online, or the app's own folder on a computer. */
export async function uploadFile(path: string, body: Blob, mode: "blob" | "local", contentType = "image/jpeg"): Promise<void> {
  if (mode === "blob") {
    const { upload } = await import("@vercel/blob/client");
    // Big files (a video) go in parts, sent side by side and retried one by one.
    await upload(path, body, { access: "private", handleUploadUrl: "/api/upload", contentType, multipart: body.size > 32 * 1024 * 1024 });
    return;
  }
  const response = await fetch(`/api/upload?path=${encodeURIComponent(path)}`, {
    method: "PUT",
    body,
    headers: { "content-type": contentType },
  });
  if (!response.ok) throw new Error(`upload ${response.status}`);
}
