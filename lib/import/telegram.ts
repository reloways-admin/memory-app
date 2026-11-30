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

/** The export path of a file the browser gave us (with or without the export's own folder). */
export function exportPath(relative: string): string {
  const parts = relative.split("/").filter(Boolean);
  const i = parts.findIndex((part) => part === "photos" || part === "files");
  return i >= 0 ? parts.slice(i).join("/") : parts.join("/");
}
