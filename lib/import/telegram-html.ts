/**
 * A Telegram chat export in its HTML form: what Telegram for macOS writes (it has no JSON), and
 * Telegram Desktop when "HTML" is chosen. The chat is in messages.html (and messages2.html, … for
 * long chats); each message carries its date in a title, its sender (or "joined": the same sender
 * as before), its words, and a link to the photo, voice message, video or place it carries.
 * Read in the browser, never uploaded. Plain patterns, no DOM, so it also runs in tests.
 */
import { mediaOf, type ChatMessage, type ChatRead, type ChatVoice } from "./whatsapp";
import type { ChatPhoto } from "./telegram";

const MONTHS: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  januar: 1, februar: 2, märz: 3, maerz: 3, mai: 5, juni: 6, juli: 7, oktober: 10, dezember: 12,
};

const pad = (n: number) => String(n).padStart(2, "0");

/** "20 February 2024, 11:14:21" (Telegram for macOS) or "20.02.2024 11:14:21 UTC+01:00" (Telegram Desktop) → "2024-02-20T11:14:21". */
export function telegramDate(title: string): string | null {
  let m = /(\d{1,2})\.(\d{1,2})\.(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})/.exec(title);
  if (m) return `${m[3]}-${pad(+m[2])}-${pad(+m[1])}T${pad(+m[4])}:${m[5]}:${m[6]}`;
  m = /(\d{1,2})\.?\s+([A-Za-zäÄ]+)\s+(\d{4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(title);
  const month = m ? MONTHS[m[2].toLowerCase()] : undefined;
  if (m && month) return `${m[3]}-${pad(month)}-${pad(+m[1])}T${pad(+m[4])}:${m[5]}:${m[6] ?? "00"}`;
  return null;
}

/** Text as the export writes it: entities decoded, <br> as new lines, other tags dropped. */
export function plainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

export type HtmlChat = ChatRead & {
  /** Places sent as a location (a map link), by message number. */
  locations: Map<number, { lat: number; lng: number }>;
};

/**
 * The messages of an HTML export (the pages in order: messages.html, messages2.html, …), with
 * sender, time, words and the file each carries; voice messages listed apart. Never throws.
 */
export function readTelegramHtml(pages: string[]): HtmlChat {
  const all: ChatMessage[] = [];
  const voices: ChatVoice[] = [];
  const locations = new Map<number, { lat: number; lng: number }>();
  let name: string | null = null;
  let sender = "";
  for (const page of pages) {
    if (name === null) {
      const header = /class="page_header"[\s\S]*?class="text bold"[^>]*>([\s\S]*?)<\/div>/.exec(page);
      name = header ? plainText(header[1]).slice(0, 80) || null : null;
    }
    const chunks = page.split(/<div class="message /).slice(1);
    for (const chunk of chunks) {
      const kind = /^([^"]*)"/.exec(chunk)?.[1] ?? "";
      if (!/\bdefault\b/.test(kind)) continue; // service lines: dates, joins, pins
      // What a forwarded message carries is inside its own block: its sender is not this one.
      const forwardedAt = chunk.indexOf('class="forwarded body"');
      const own = forwardedAt >= 0 ? chunk.slice(0, forwardedAt) : chunk;
      const from = /class="from_name"[^>]*>([\s\S]*?)<\/div>/.exec(own);
      if (from && !/\bjoined\b/.test(kind)) sender = plainText(from[1].replace(/<span[\s\S]*?<\/span>/g, "")).slice(0, 80);
      const title = /class="pull_right date details" title="([^"]+)"/.exec(chunk)?.[1] ?? "";
      const at = telegramDate(title);
      const text = /<div class="text">([\s\S]*?)<\/div>/.exec(chunk);
      const photo = /class="photo_wrap[^"]*" href="([^"]+)"/.exec(chunk)?.[1];
      const voice = /class="[^"]*media_voice_message[^"]*" href="([^"]+)"/.exec(chunk)?.[1];
      const video = /class="video_file_wrap[^"]*" href="([^"]+)"/.exec(chunk)?.[1];
      const place = /class="[^"]*media_location[^"]*" href="https?:\/\/maps\.google\.com\/\?q=(-?[\d.]+),(-?[\d.]+)"/.exec(chunk);
      // Sent "as a file" (a photo or video at full size, a ticket, a song): its kind from its name.
      const document = /class="[^"]*block_link media_(?:file|audio_file)[^"]*" href="([^"]+)"/.exec(chunk)?.[1];
      const file = photo ?? voice ?? video ?? document ?? null;
      const i = all.length;
      all.push({
        i,
        from: sender,
        at,
        text: text ? plainText(text[1]).slice(0, 4000) : "",
        file,
        media: photo ? "photo" : voice ? "voice" : video ? "video" : file ? mediaOf(file) : null,
      });
      if (voice) voices.push({ file: voice, from: sender, sentAt: at });
      if (place) locations.set(i, { lat: Number(place[1]), lng: Number(place[2]) });
    }
  }
  const days = all.flatMap((message) => (message.at ? [message.at.slice(0, 10)] : [])).sort();
  return { app: "telegram", name, messages: all.length, first: days[0] ?? null, last: days[days.length - 1] ?? null, voices, all, locations };
}

/** The pages of an HTML export in order (messages.html, messages2.html, …), from the files the browser gave. */
export function htmlPagesInOrder<T extends { path: string }>(files: T[]): T[] {
  const number = (path: string) => Number(/messages(\d*)\.html$/.exec(path)?.[1] || 1);
  return files.filter((file) => /(^|\/)messages\d*\.html$/.test(file.path)).sort((a, b) => number(a.path) - number(b.path));
}

/**
 * The photos and videos of an HTML export, as the photo import takes them from result.json: each
 * with its time and words (sent with it, or the same sender's next or previous words within a
 * few minutes).
 */
export function chatPhotosFromHtml(chat: ChatRead): ChatPhoto[] {
  const minutes = (value: string | null) => (value ? new Date(`${value}Z`).getTime() / 60_000 : NaN);
  return chat.all.flatMap((message, index) => {
    if (!message.file || !message.at || (message.media !== "photo" && message.media !== "video")) return [];
    let text = message.text;
    if (!text) {
      for (const near of [chat.all[index + 1], chat.all[index - 1]]) {
        if (!near || near.from !== message.from || near.file || !near.text) continue;
        if (Math.abs(minutes(near.at) - minutes(message.at)) > 3) continue;
        text = near.text;
        break;
      }
    }
    return [{ path: message.file, takenAt: message.at, text: text.slice(0, 500), from: message.from }];
  });
}
