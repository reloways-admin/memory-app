/**
 * Recordings: a voice message from WhatsApp or Telegram, a voice memo, an old cassette copied to a
 * file, or something recorded here. Shared by the browser (choosing, recording, the waveform) and
 * the server (which paths and types may be stored). The file is kept as it came: never converted.
 */

/** The file types a recording may have, by the extension it is stored under (m/<id>/audio.<ext>). */
export const AUDIO_TYPES = {
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  webm: "audio/webm",
  aac: "audio/aac",
} as const;

export type AudioExt = keyof typeof AUDIO_TYPES;

export const AUDIO_EXTS = Object.keys(AUDIO_TYPES) as AudioExt[];

/** What the file picker offers: the extensions, and the types phones report for them. */
export const AUDIO_ACCEPT = "audio/*,.m4a,.mp3,.wav,.ogg,.opus,.webm,.aac";

/** A long recording (an hour of WAV is about 600 MB; voice messages are well under 1 MB a minute). */
export const AUDIO_MAX_BYTES = 300 * 1024 * 1024;

/** Recording here stops by itself after this long, so a forgotten tab doesn't record for hours. */
export const RECORD_MAX_SECONDS = 15 * 60;

/** How many bars a recording's waveform has. */
export const PEAK_COUNT = 48;

const MIME_EXT: Record<string, AudioExt> = {
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/m4a": "m4a",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/vnd.wave": "wav",
  "audio/ogg": "ogg",
  "audio/opus": "opus",
  "audio/webm": "webm",
  "video/webm": "webm",
  "audio/aac": "aac",
  "audio/x-aac": "aac",
};

/**
 * The extension a chosen or recorded file is kept under, or null when it isn't a recording we
 * keep. The name decides first (phones often report no type for .opus), then the reported type.
 */
export function audioExtOf(file: { name?: string; type?: string }): AudioExt | null {
  const fromName = /\.([a-z0-9]{2,5})$/i.exec(file.name ?? "")?.[1]?.toLowerCase();
  if (fromName && fromName in AUDIO_TYPES) return fromName as AudioExt;
  const type = (file.type ?? "").split(";")[0].trim().toLowerCase();
  return MIME_EXT[type] ?? null;
}

/** "m/<id>/audio.m4a" and the like: the only place a memory's recording is stored. */
export function audioPathFor(id: string, ext: AudioExt): string {
  return `m/${id}/audio.${ext}`;
}

/** A recording ("audio.m4a"), or one of a chat moment's voice messages ("audio-3.opus"). */
export const AUDIO_PATH = /\/audio(-\d{1,3})?\.(m4a|mp3|wav|ogg|opus|webm|aac)$/;

/** The type a stored recording is sent with. */
export function audioTypeOf(path: string): string | null {
  const ext = /\.([a-z0-9]+)$/.exec(path)?.[1] as AudioExt | undefined;
  return ext && ext in AUDIO_TYPES ? AUDIO_TYPES[ext] : null;
}

/** Every type a browser may report for a recording, for the upload's permission. */
export const AUDIO_UPLOAD_TYPES = [...new Set([...Object.values(AUDIO_TYPES), ...Object.keys(MIME_EXT)])];

/** "WhatsApp · Familie · sent by Ruth": where a voice message came from. */
export function chatLine(chat: { app: string | null; name: string | null; speaker: string | null } | null, sentBy: (who: string) => string): string | null {
  if (!chat?.app) return null;
  const app = chat.app === "whatsapp" ? "WhatsApp" : chat.app === "telegram" ? "Telegram" : chat.app;
  return [app, chat.name, chat.speaker ? sentBy(chat.speaker) : null].filter(Boolean).join(" · ");
}

/** 0:48, 3:41, 1:02:05. */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return "";
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/**
 * The waveform of a recording: the loudest moment in each of PEAK_COUNT equal parts, from 0 to
 * 100, scaled so the loudest part fills the height (a quiet old recording still shows its shape).
 */
export function peaksOf(channels: Float32Array[], count = PEAK_COUNT): number[] {
  const length = channels[0]?.length ?? 0;
  if (!length) return [];
  const size = Math.max(1, Math.floor(length / count));
  const raw: number[] = [];
  for (let part = 0; part < count; part++) {
    const from = part * size;
    const to = Math.min(length, from + size);
    let max = 0;
    // Every 8th sample is enough for a bar's height, and keeps an hour's recording quick.
    for (const data of channels) for (let i = from; i < to; i += 8) max = Math.max(max, Math.abs(data[i] ?? 0));
    raw.push(max);
  }
  const loudest = Math.max(...raw, 0.0001);
  return raw.map((value) => Math.max(4, Math.round((value / loudest) * 100)));
}

/** A recording's waveform when it couldn't be read (some browsers can't open every file): a calm, even shape. */
export function quietPeaks(count = PEAK_COUNT): number[] {
  return Array.from({ length: count }, (_, i) => 30 + Math.round(18 * Math.abs(Math.sin(i * 0.9)) + 10 * Math.abs(Math.sin(i * 0.37))));
}

/** Only sane waveforms are stored: PEAK_COUNT whole numbers from 0 to 100. */
export function cleanPeaks(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length !== PEAK_COUNT) return null;
  const out = value.map((n) => (typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : NaN));
  return out.some(Number.isNaN) ? null : out;
}
