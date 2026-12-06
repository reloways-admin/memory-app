import "server-only";
import path from "node:path";
import type { InferenceSession } from "onnxruntime-node";
import {
  decodeYunet,
  DETECT_SIZE,
  faceSquare,
  insideTile,
  keepBest,
  moveFound,
  READ_SIZE,
  readSquare,
  tiles,
  TRIAL_LENGTH,
  type Found,
} from "./face-model";

/**
 * The second face model on the server (lib/face-model.ts): the faces on one photo, each with its
 * box and five points (as parts of the photo's width and height) and its pattern of 512 numbers.
 * The photo is read here and goes nowhere else.
 */

type Models = { ort: typeof import("onnxruntime-node"); find: InferenceSession; read: InferenceSession };

let loading: Promise<Models> | null = null;

function models(): Promise<Models> {
  loading ??= (async () => {
    const ort = await import("onnxruntime-node");
    const dir = path.join(process.cwd(), "models", "faces");
    const options = { intraOpNumThreads: 2, graphOptimizationLevel: "all" as const };
    const [find, read] = await Promise.all([
      ort.InferenceSession.create(path.join(dir, "yunet-2023mar.onnx"), options),
      ort.InferenceSession.create(path.join(dir, "facenet512-vggface2.onnx"), options),
    ]);
    return { ort, find, read };
  })();
  loading.catch(() => {
    loading = null;
  });
  return loading;
}

export type TrialFace = {
  box: { x: number; y: number; w: number; h: number };
  points: number[];
  score: number;
  pattern: Float32Array;
};

/** Faces smaller than this many pixels, with the photo seen at LOOK pixels, are too small to tell anyone apart. */
const SMALLEST = 24;
/** The photo's longest side for the closer look on tiles (as the first model looks at it). */
const LOOK = 1280;
/** At most this many faces on one photo. */
const MOST = 40;

type Raw = { data: Buffer; width: number; height: number; channels: number };

async function rawOf(sharp: (typeof import("sharp"))["default"], input: Buffer | Raw, width?: number, height?: number): Promise<Raw> {
  const image = Buffer.isBuffer(input) ? sharp(input).rotate() : sharp(input.data, { raw: { width: input.width, height: input.height, channels: input.channels as 3 } });
  const sized = width && height ? image.resize(width, height, { fit: "fill" }) : image;
  const { data, info } = await sized.removeAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, channels: info.channels };
}

/** One look by YuNet at a square: the photo part at (x, y), already the right size, padded with black. */
async function look(m: Models, raw: Raw, x: number, y: number): Promise<Found[]> {
  const plane = DETECT_SIZE * DETECT_SIZE;
  const input = new Float32Array(3 * plane);
  const w = Math.min(DETECT_SIZE, raw.width - x);
  const h = Math.min(DETECT_SIZE, raw.height - y);
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      const at = ((y + row) * raw.width + (x + col)) * raw.channels;
      const to = row * DETECT_SIZE + col;
      // YuNet reads blue, green, red, as OpenCV keeps them, from 0 to 255.
      input[to] = raw.data[at + 2];
      input[plane + to] = raw.data[at + 1];
      input[2 * plane + to] = raw.data[at];
    }
  }
  const result = await m.find.run({ input: new m.ort.Tensor("float32", input, [1, 3, DETECT_SIZE, DETECT_SIZE]) });
  const out: Record<string, Float32Array> = {};
  for (const [name, tensor] of Object.entries(result)) out[name] = tensor.data as Float32Array;
  return decodeYunet(out);
}

/** The faces on a photo (its file's bytes); none when it can't be read. */
export async function trialFacesIn(file: Buffer): Promise<TrialFace[]> {
  const m = await models();
  const sharp = (await import("sharp")).default;
  const full = await rawOf(sharp, file);
  const longest = Math.max(full.width, full.height);

  // The whole photo in one square, then, for a big photo, a closer look tile by tile.
  const scale = Math.min(1, DETECT_SIZE / longest);
  const whole = await rawOf(sharp, full, Math.max(1, Math.round(full.width * scale)), Math.max(1, Math.round(full.height * scale)));
  let found = (await look(m, whole, 0, 0)).map((face) => moveFound(face, 1 / scale));
  if (longest > DETECT_SIZE * 1.5) {
    const closer = Math.min(1, LOOK / longest);
    const near = await rawOf(sharp, full, Math.max(1, Math.round(full.width * closer)), Math.max(1, Math.round(full.height * closer)));
    for (const at of tiles(near.width, near.height)) {
      const onTile = (await look(m, near, at.x, at.y)).map((face) => moveFound(face, 1, at.x, at.y)).filter((face) => insideTile(face, at, near.width, near.height));
      found = found.concat(onTile.map((face) => moveFound(face, 1 / closer)));
    }
  }
  const smallest = (SMALLEST * longest) / Math.max(LOOK, longest);
  const faces = keepBest(found)
    .filter((face) => face.w >= smallest && face.h >= smallest)
    .slice(0, MOST);
  if (faces.length === 0) return [];

  // Each face cut out, level, from a copy of the photo near its own size (sharper than shrinking a lot at once).
  const levels: Raw[] = [full];
  const squares = new Float32Array(faces.length * 3 * READ_SIZE * READ_SIZE);
  for (const [index, face] of faces.entries()) {
    let level = 0;
    while (face.w / 2 ** level / READ_SIZE > 2 && level < 3) level++;
    if (!levels[level]) {
      const factor = 2 ** level;
      levels[level] = await rawOf(sharp, full, Math.max(1, Math.round(full.width / factor)), Math.max(1, Math.round(full.height / factor)));
    }
    const raw = levels[level];
    const factor = full.width / raw.width;
    const at = faceSquare(moveFound(face, 1 / factor));
    squares.set(readSquare(raw.data, raw.width, raw.height, raw.channels, at), index * 3 * READ_SIZE * READ_SIZE);
  }
  const result = await m.read.run({ input: new m.ort.Tensor("float32", squares, [faces.length, 3, READ_SIZE, READ_SIZE]) });
  const patterns = result.embedding.data as Float32Array;

  const W = full.width;
  const H = full.height;
  const part = (n: number, whole: number) => Math.round(Math.min(1, Math.max(0, n / whole)) * 1e4) / 1e4;
  return faces.map((face, index) => {
    const x = part(face.x, W);
    const y = part(face.y, H);
    return {
      box: { x, y, w: Math.min(1 - x, part(face.w, W)), h: Math.min(1 - y, part(face.h, H)) },
      points: face.points.map((value, i) => part(value, i % 2 === 0 ? W : H)),
      score: Math.round(face.score * 1000) / 1000,
      pattern: patterns.slice(index * TRIAL_LENGTH, (index + 1) * TRIAL_LENGTH),
    };
  });
}
