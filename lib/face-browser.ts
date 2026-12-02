import type { FaceBox } from "./faces";

/**
 * Finding faces on a photo here, in the browser (lib/faces.ts): where each face is and its pattern
 * of 128 numbers. The models come from this site (public/models/face, from @vladmandic/face-api,
 * MIT) and run on this device; the photo is never sent anywhere.
 */

type FaceApi = typeof import("@vladmandic/face-api");

const MODELS = "/models/face";
/** Photos are looked at no larger than this, which keeps it quick and still finds small faces. */
const LONGEST = 1280;
/** Faces smaller than this (in pixels, as looked at) are too small to tell anyone apart. */
const SMALLEST = 28;

let ready: Promise<FaceApi> | null = null;

/** The face library and its three models, loaded once. */
export function faceApi(): Promise<FaceApi> {
  ready ??= (async () => {
    const api = await import("@vladmandic/face-api");
    await Promise.all([api.nets.ssdMobilenetv1.loadFromUri(MODELS), api.nets.faceLandmark68Net.loadFromUri(MODELS), api.nets.faceRecognitionNet.loadFromUri(MODELS)]);
    return api;
  })();
  ready.catch(() => {
    ready = null;
  });
  return ready;
}

export type FoundFace = { box: FaceBox; pattern: number[]; score: number };

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("image"));
    image.src = src;
  });
}

/** The faces on one photo (none when it can't be opened). */
export async function facesIn(src: string): Promise<FoundFace[]> {
  const api = await faceApi();
  const image = await load(src);
  const scale = Math.min(1, LONGEST / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
  const found = await api.detectAllFaces(canvas, new api.SsdMobilenetv1Options({ minConfidence: 0.5, maxResults: 40 })).withFaceLandmarks().withFaceDescriptors();
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  return found
    .filter((face) => face.detection.box.width >= SMALLEST && face.detection.box.height >= SMALLEST)
    .map((face) => {
      const { x, y, width, height } = face.detection.box;
      const left = clamp(x / canvas.width);
      const top = clamp(y / canvas.height);
      return {
        box: { x: left, y: top, w: Math.min(1 - left, width / canvas.width), h: Math.min(1 - top, height / canvas.height) },
        pattern: Array.from(face.descriptor, (n) => Math.round(n * 1e5) / 1e5),
        score: Math.round(face.detection.score * 1000) / 1000,
      };
    });
}
