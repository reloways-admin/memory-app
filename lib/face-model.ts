/**
 * The second face model, tried quietly beside the first one (lib/faces.ts, face-api in the
 * browser): YuNet finds the faces and FaceNet-512 turns each into a pattern of 512 numbers, on the
 * server (lib/face-server.ts). Nothing anyone sees uses it yet: its patterns are kept apart
 * (face_trials) and only compared with the faces already named by hand (lib/face-trial-eval.ts).
 * The parts here need no model, so they can be tested.
 *
 * Models (models/faces, see its README): YuNet 2023mar from the OpenCV Zoo (MIT), and FaceNet's
 * InceptionResnetV1 trained on VGGFace2 (MIT, davidsandberg/facenet through timesler/facenet-pytorch),
 * exported to ONNX.
 */

/** YuNet looks at a square of this many pixels. */
export const DETECT_SIZE = 640;
/** Its three grids: one cell every 8, 16 and 32 pixels. */
export const STRIDES = [8, 16, 32] as const;
/** FaceNet reads a face as a square of this many pixels. */
export const READ_SIZE = 160;
/** How many numbers a pattern has. */
export const TRIAL_LENGTH = 512;
/** How sure YuNet must be to keep a face (0 to 1); the evaluation can ask for more. */
export const KEEP_SCORE = 0.6;
/** Room around the found face, as part of its size, when it is cut out for FaceNet. */
export const MARGIN = 0.2;

/** A face as found: its box and five points (eyes, nose, mouth corners) in pixels, and how sure. */
export type Found = { x: number; y: number; w: number; h: number; score: number; points: number[] };

/** YuNet's twelve outputs, by name (cls_8, obj_8, bbox_8, kps_8, … for each grid). */
export type YunetOutputs = Record<string, Float32Array | number[]>;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * The faces in YuNet's outputs for one square of DETECT_SIZE pixels, as OpenCV reads them
 * (FaceDetectorYN): per grid cell a score (the root of class and object scores), a box from the
 * cell's corner and five points.
 */
export function decodeYunet(out: YunetOutputs, threshold = KEEP_SCORE, size = DETECT_SIZE): Found[] {
  const found: Found[] = [];
  for (const stride of STRIDES) {
    const cls = out[`cls_${stride}`];
    const obj = out[`obj_${stride}`];
    const bbox = out[`bbox_${stride}`];
    const kps = out[`kps_${stride}`];
    if (!cls || !obj || !bbox || !kps) continue;
    const cols = Math.floor(size / stride);
    const rows = Math.floor(size / stride);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const score = Math.sqrt(clamp01(cls[i]) * clamp01(obj[i]));
        if (!(score >= threshold)) continue;
        const cx = (c + bbox[i * 4]) * stride;
        const cy = (r + bbox[i * 4 + 1]) * stride;
        const w = Math.exp(bbox[i * 4 + 2]) * stride;
        const h = Math.exp(bbox[i * 4 + 3]) * stride;
        const points: number[] = [];
        for (let n = 0; n < 5; n++) {
          points.push((kps[i * 10 + 2 * n] + c) * stride, (kps[i * 10 + 2 * n + 1] + r) * stride);
        }
        found.push({ x: cx - w / 2, y: cy - h / 2, w, h, score, points });
      }
    }
  }
  return found;
}

type Box = { x: number; y: number; w: number; h: number };

/** How much two boxes overlap: the shared area over the area of both (0 to 1). */
export function iou(a: Box, b: Box): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const shared = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const both = a.w * a.h + b.w * b.h - shared;
  return both > 0 ? shared / both : 0;
}

/** One box per face: the surest first, and any box overlapping a kept one by more than `overlap` left out. */
export function keepBest<T extends Box & { score: number }>(list: T[], overlap = 0.3): T[] {
  const kept: T[] = [];
  for (const item of [...list].sort((a, b) => b.score - a.score)) {
    if (kept.every((other) => iou(item, other) <= overlap)) kept.push(item);
  }
  return kept;
}

/** The same face in other pixels: moved by (dx, dy) and scaled by `scale`. */
export function moveFound(face: Found, scale: number, dx = 0, dy = 0): Found {
  return {
    x: face.x * scale + dx,
    y: face.y * scale + dy,
    w: face.w * scale,
    h: face.h * scale,
    score: face.score,
    points: face.points.map((value, index) => value * scale + (index % 2 === 0 ? dx : dy)),
  };
}

/**
 * Where to look a second time, closer (squares of `tile` pixels on the photo made `width` by
 * `height`, overlapping by a quarter), so small faces in a group photo are found too.
 */
export function tiles(width: number, height: number, tile = DETECT_SIZE): { x: number; y: number }[] {
  const steps = (whole: number) => {
    if (whole <= tile) return [0];
    const step = Math.round(tile * 0.75);
    const out: number[] = [];
    for (let at = 0; at + tile < whole; at += step) out.push(at);
    out.push(whole - tile);
    return out;
  };
  return steps(height).flatMap((y) => steps(width).map((x) => ({ x, y })));
}

/** Whether a face found on a tile lies inside it (or reaches only the photo's own edge): cut faces are left to the whole view. */
export function insideTile(face: Box, at: { x: number; y: number }, width: number, height: number, tile = DETECT_SIZE, room = 2): boolean {
  const left = face.x - at.x;
  const top = face.y - at.y;
  const right = at.x + tile - (face.x + face.w);
  const bottom = at.y + tile - (face.y + face.h);
  return (left >= -room || at.x === 0) && (top >= -room || at.y === 0) && (right >= -room || at.x + tile >= width) && (bottom >= -room || at.y + tile >= height);
}

/**
 * How a square of READ_SIZE pixels for FaceNet lies on the photo: the face's box with MARGIN
 * around it, turned so the eyes are level. Returns where each of the square's pixels comes from
 * (x = ax·u + bx·v + cx, y = ay·u + by·v + cy, for the pixel's middle u+0.5, v+0.5).
 */
export function faceSquare(face: Found, size = READ_SIZE, margin = MARGIN): { ax: number; bx: number; cx: number; ay: number; by: number; cy: number } {
  const [rx, ry, lx, ly] = face.points;
  const turned = Number.isFinite(rx) && Number.isFinite(lx) ? Math.atan2(ly - ry, lx - rx) : 0;
  // A nearly level face is left as it is; a very turned one is likely a wrong point.
  const angle = Math.abs(turned) < (2 * Math.PI) / 180 || Math.abs(turned) > Math.PI / 3 ? 0 : turned;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const width = face.w * (1 + margin);
  const height = face.h * (1 + margin);
  const mx = face.x + face.w / 2;
  const my = face.y + face.h / 2;
  // u, v in 0..size → local (−width/2..width/2, −height/2..height/2) → turned → photo.
  const su = width / size;
  const sv = height / size;
  return {
    ax: su * cos,
    bx: -sv * sin,
    cx: mx - (width / 2) * cos + (height / 2) * sin,
    ay: su * sin,
    by: sv * cos,
    cy: my - (width / 2) * sin - (height / 2) * cos,
  };
}

/**
 * The square for FaceNet, read from RGB pixels (`channels` a pixel, `width` by `height`) by
 * blending the four nearest pixels, as three planes (red, green, blue) of numbers around 0:
 * (value − 127.5) / 128, as the model was trained. Outside the photo counts as grey.
 */
export function readSquare(pixels: Uint8Array, width: number, height: number, channels: number, at: ReturnType<typeof faceSquare>, size = READ_SIZE): Float32Array {
  const plane = size * size;
  const out = new Float32Array(3 * plane);
  for (let v = 0; v < size; v++) {
    for (let u = 0; u < size; u++) {
      const x = at.ax * (u + 0.5) + at.bx * (v + 0.5) + at.cx - 0.5;
      const y = at.ay * (u + 0.5) + at.by * (v + 0.5) + at.cy - 0.5;
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const fx = x - x0;
      const fy = y - y0;
      for (let ch = 0; ch < 3; ch++) {
        const get = (px: number, py: number) => (px < 0 || py < 0 || px >= width || py >= height ? 127.5 : pixels[(py * width + px) * channels + ch]);
        const value = get(x0, y0) * (1 - fx) * (1 - fy) + get(x0 + 1, y0) * fx * (1 - fy) + get(x0, y0 + 1) * (1 - fx) * fy + get(x0 + 1, y0 + 1) * fx * fy;
        out[ch * plane + v * size + u] = (value - 127.5) / 128;
      }
    }
  }
  return out;
}

/** A pattern kept as text: its 512 numbers as 4-byte floats, in base64. */
export function encodePattern(pattern: Float32Array | number[]): string {
  const floats = pattern instanceof Float32Array ? pattern : Float32Array.from(pattern);
  return Buffer.from(floats.buffer, floats.byteOffset, floats.byteLength).toString("base64");
}

/** The pattern back from its text (an empty one when it isn't TRIAL_LENGTH numbers). */
export function decodePattern(text: string): Float32Array {
  const bytes = Buffer.from(text, "base64");
  if (bytes.length !== TRIAL_LENGTH * 4) return new Float32Array(0);
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return new Float32Array(copy.buffer);
}

/** A pattern made to length 1, so that patterns compare by angle alone. */
export function unitLength(pattern: Float32Array): Float32Array {
  let sum = 0;
  for (let i = 0; i < pattern.length; i++) sum += pattern[i] * pattern[i];
  const length = Math.sqrt(sum) || 1;
  return pattern.map((n) => n / length);
}
