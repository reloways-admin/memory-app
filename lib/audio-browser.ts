/**
 * Reading sound files in the browser (recording here, a chosen file, a chat's voice messages):
 * their waveform and length, a fingerprint so the same file comes in once, and a version the
 * browser can play when it can't play the file as it is (Safari and WhatsApp's .opus).
 */
import { peaksOf } from "./audio";

/** Reading a whole file into memory for its waveform is only done for files this size or smaller. */
const DECODE_MAX_BYTES = 60 * 1024 * 1024;

/** Whether this browser plays the file as it is. */
export function playsNatively(type: string): boolean {
  if (typeof document === "undefined") return true;
  const probe = document.createElement("audio");
  const forms = /ogg|opus/.test(type) ? ["audio/ogg; codecs=opus", "audio/ogg"] : [type];
  return forms.some((form) => probe.canPlayType(form) !== "");
}

type OpusDecoder = {
  ready: Promise<void>;
  decodeFile(data: Uint8Array): Promise<{ channelData: Float32Array[]; samplesDecoded: number; sampleRate: number }>;
  free(): void;
};

/**
 * The Opus decoder (ogg-opus-decoder, MIT, public/vendor), loaded once and only where it is
 * needed: its browser build is served as it is, so it never enters the app's own bundle.
 */
let decoderScript: Promise<(new () => OpusDecoder) | null> | null = null;
function opusDecoder(): Promise<(new () => OpusDecoder) | null> {
  decoderScript ??= new Promise((resolve) => {
    const found = () => (window as unknown as Record<string, { OggOpusDecoder?: new () => OpusDecoder } | undefined>)["ogg-opus-decoder"]?.OggOpusDecoder ?? null;
    if (found()) return resolve(found());
    const script = document.createElement("script");
    script.src = "/vendor/ogg-opus-decoder-1.7.5.min.js";
    script.async = true;
    script.onload = () => resolve(found());
    script.onerror = () => {
      decoderScript = null;
      resolve(null);
    };
    document.head.appendChild(script);
  });
  return decoderScript;
}

/** Ogg Opus (WhatsApp, Telegram) decoded to samples, for browsers that can't open it themselves. */
async function decodeOpus(blob: Blob): Promise<{ channels: Float32Array[]; sampleRate: number } | null> {
  try {
    const OggOpusDecoder = await opusDecoder();
    if (!OggOpusDecoder) return null;
    const decoder = new OggOpusDecoder();
    await decoder.ready;
    const result = await decoder.decodeFile(new Uint8Array(await blob.arrayBuffer()));
    decoder.free();
    if (!result.samplesDecoded) return null;
    return { channels: result.channelData, sampleRate: result.sampleRate };
  } catch {
    return null;
  }
}

function isOpus(blob: Blob, name = ""): boolean {
  return /ogg|opus/.test(blob.type) || /\.(ogg|opus)$/i.test(name);
}

/** The waveform and length of a recording, read in the browser; null when it can't be opened. */
export async function readSound(blob: Blob, name = ""): Promise<{ peaks: number[]; duration: number } | null> {
  if (blob.size > DECODE_MAX_BYTES) return null;
  if (typeof AudioContext !== "undefined") {
    const context = new AudioContext();
    try {
      const buffer = await context.decodeAudioData(await blob.arrayBuffer());
      const channels = Array.from({ length: Math.min(buffer.numberOfChannels, 2) }, (_, i) => buffer.getChannelData(i));
      return { peaks: peaksOf(channels), duration: buffer.duration };
    } catch {
      // Safari can't open Ogg Opus itself: decoded below.
    } finally {
      void context.close();
    }
  }
  if (isOpus(blob, name)) {
    const decoded = await decodeOpus(blob);
    if (decoded) return { peaks: peaksOf(decoded.channels.slice(0, 2)), duration: decoded.channels[0].length / decoded.sampleRate };
  }
  return null;
}

/** A file's length from the browser's own player, when its waveform couldn't be read. */
export function lengthOf(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    const audio = new Audio();
    let settled = false;
    const done = (value: number | null) => {
      if (settled) return;
      settled = true;
      audio.removeAttribute("src");
      resolve(value);
    };
    audio.preload = "metadata";
    audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : null);
    audio.onerror = () => done(null);
    setTimeout(() => done(null), 8000);
    audio.src = url;
  });
}

/** A file's fingerprint: the first 32 hex digits of its SHA-256. */
export async function fileHash(blob: Blob): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
  return Array.from(digest.slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** 16-bit WAV from samples: what every browser plays. */
function wavOf(channels: Float32Array[], sampleRate: number): Blob {
  const mono = channels.length > 1 ? channels[0].map((value, i) => (value + channels[1][i]) / 2) : channels[0];
  const data = new DataView(new ArrayBuffer(44 + mono.length * 2));
  const text = (at: number, value: string) => [...value].forEach((char, i) => data.setUint8(at + i, char.charCodeAt(0)));
  text(0, "RIFF");
  data.setUint32(4, 36 + mono.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, 1, true);
  data.setUint32(24, sampleRate, true);
  data.setUint32(28, sampleRate * 2, true);
  data.setUint16(32, 2, true);
  data.setUint16(34, 16, true);
  text(36, "data");
  data.setUint32(40, mono.length * 2, true);
  for (let i = 0; i < mono.length; i++) data.setInt16(44 + i * 2, Math.max(-1, Math.min(1, mono[i])) * 0x7fff, true);
  return new Blob([data.buffer], { type: "audio/wav" });
}

/**
 * An address the browser can play: the file itself, or, where the browser can't open Ogg Opus
 * (Safari), the same sound decoded here into a WAV kept only in this tab. The stored file stays
 * as it is. Null when it can't be played at all.
 */
export async function playableUrl(source: string | Blob, type: string): Promise<string | null> {
  if (playsNatively(type)) return typeof source === "string" ? source : URL.createObjectURL(source);
  if (!/ogg|opus/.test(type)) return null;
  const blob = typeof source === "string" ? await fetch(source).then((response) => (response.ok ? response.blob() : null)) : source;
  if (!blob) return null;
  const decoded = await decodeOpus(blob);
  return decoded ? URL.createObjectURL(wavOf(decoded.channels, decoded.sampleRate)) : null;
}
