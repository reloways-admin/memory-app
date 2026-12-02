import { mediaOf, type ChatMessage, type ChatRead, type ChatVoice } from "./whatsapp";

/**
 * A Telegram chat export (Telegram Desktop → Export chat history, format "JSON"): its result.json
 * lists every message with its date, sender and text, and the path of the photo it carries.
 * Read in the browser: only the photos and the few words that belong to each are sent on, never
 * the chat itself.
 */
export type ChatPhoto = {
  /** The photo's path inside the export, e.g. "photos/photo_12@12-05-2019_14-33-20.jpg". */
  path: string;
  /** "YYYY-MM-DDTHH:MM:SS" (the export's local time). */
  takenAt: string;
  /** The words sent with the photo, or the sender's next or previous words within a few minutes. */
  text: string;
  from: string;
};

type Entity = string | { text?: unknown };
type Message = {
  type?: unknown;
  date?: unknown;
  from?: unknown;
  text?: unknown;
  photo?: unknown;
  file?: unknown;
  mime_type?: unknown;
};

const MAX_TEXT = 500;
/** How close (in minutes) a separate message must be to count as the photo's words. */
const NEAR_MINUTES = 3;

function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return (value as Entity[]).map((part) => (typeof part === "string" ? part : typeof part?.text === "string" ? part.text : "")).join("");
  }
  return "";
}

function messagesOf(data: unknown): Message[] {
  if (!data || typeof data !== "object") return [];
  const root = data as { messages?: unknown; chats?: { list?: unknown } };
  if (Array.isArray(root.messages)) return root.messages as Message[];
  // A whole-account export: every chat's messages.
  if (Array.isArray(root.chats?.list)) {
    return (root.chats.list as { messages?: unknown }[]).flatMap((chat) => (Array.isArray(chat?.messages) ? (chat.messages as Message[]) : []));
  }
  return [];
}

const validDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(value);
const minutes = (date: string) => new Date(`${date}Z`).getTime() / 60_000;

/** The photos in a Telegram export's result.json, each with its date and words. Never throws. */
export function readTelegramExport(json: string): ChatPhoto[] {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return [];
  }
  const all = messagesOf(data).filter((message) => message?.type === "message" && validDate(message.date));
  const photos: ChatPhoto[] = [];
  all.forEach((message, index) => {
    const path =
      typeof message.photo === "string"
        ? message.photo
        : typeof message.file === "string" && typeof message.mime_type === "string" && message.mime_type.startsWith("image/")
          ? message.file
          : null;
    if (!path || path.startsWith("(")) return; // "(File not included...)" when photos weren't exported
    const date = message.date as string;
    const from = typeof message.from === "string" ? message.from : "";
    let text = textOf(message.text).trim();
    if (!text) {
      // Photos are often sent first and described in the next message (or the one before).
      for (const near of [all[index + 1], all[index - 1]]) {
        if (!near || near.from !== message.from || near.photo || near.file) continue;
        if (Math.abs(minutes(near.date as string) - minutes(date)) > NEAR_MINUTES) continue;
        text = textOf(near.text).trim();
        if (text) break;
      }
    }
    photos.push({ path, takenAt: date, text: text.slice(0, MAX_TEXT), from: from.slice(0, 80) });
  });
  return photos;
}

/**
 * What a Telegram export keeps beside the photos and videos that were sent: small previews of
 * videos and files, pictures of shared links, stickers, profile pictures (also as photos/author_…),
 * and the page's own icons.
 * None of these is a memory.
 */
export function isTelegramExtra(relative: string): boolean {
  return /(^|\/)(thumbs|webpage_thumbs|stickers|profile_pictures|images|css|js)\//i.test(relative) || /_thumb\.(jpe?g|png|webp)$/i.test(relative) || /(^|\/)(author_\d+|avatar)\.(jpe?g|png)$/i.test(relative);
}

/** The export path of a file the browser gave us (with or without the export's own folder). */
export function exportPath(relative: string): string {
  const parts = relative.split("/").filter(Boolean);
  const i = parts.findIndex((part) => ["photos", "files", "voice_messages", "video_files", "round_video_messages"].includes(part));
  return i >= 0 ? parts.slice(i).join("/") : parts.join("/");
}

/**
 * The voice messages in a Telegram export's result.json ("Voice messages" ticked when exporting),
 * with who sent them and when, and the chat's name and span. Never throws.
 */
export function readTelegramVoices(json: string): ChatRead {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return { app: "telegram", name: null, messages: 0, first: null, last: null, voices: [], all: [] };
  }
  const all = messagesOf(data).filter((message) => message?.type === "message" && validDate(message.date));
  const name = data && typeof data === "object" && typeof (data as { name?: unknown }).name === "string" ? ((data as { name: string }).name.slice(0, 80) || null) : null;
  const voices: ChatVoice[] = [];
  for (const message of all as (Message & { media_type?: unknown })[]) {
    if (message.media_type !== "voice_message" && message.media_type !== "audio_file") continue;
    const file = typeof message.file === "string" && !message.file.startsWith("(") ? message.file : null;
    if (!file) continue;
    voices.push({ file, from: (typeof message.from === "string" ? message.from : "").slice(0, 80), sentAt: message.date as string });
  }
  const days = all.map((message) => (message.date as string).slice(0, 10)).sort();
  const messages: ChatMessage[] = (all as (Message & { media_type?: unknown })[]).map((message, i) => {
    const file =
      typeof message.photo === "string" && !message.photo.startsWith("(")
        ? message.photo
        : typeof message.file === "string" && !message.file.startsWith("(") && message.media_type !== "sticker" && message.media_type !== "animation"
          ? message.file
          : null;
    return {
      i,
      from: (typeof message.from === "string" ? message.from : "").slice(0, 80),
      at: message.date as string,
      text: textOf(message.text).trim(),
      file,
      media: file ? (typeof message.photo === "string" ? "photo" : message.media_type === "voice_message" ? "voice" : mediaOf(file)) : null,
    };
  });
  return { app: "telegram", name, messages: all.length, first: days[0] ?? null, last: days[days.length - 1] ?? null, voices, all: messages };
}
