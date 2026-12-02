/**
 * A WhatsApp chat export ("Export chat" with media, from the phone): a ZIP with the chat as text
 * (_chat.txt on an iPhone, "WhatsApp Chat with ….txt" on Android) and the media beside it. Read in
 * the browser: only the voice messages chosen are sent on, never the chat's words.
 *
 * The text differs by phone and language, so little is assumed: a message starts with a date and
 * a time, then the sender and a colon. A voice message is a line that names one of the export's
 * own sound files. Its day comes from the file's name where it has one (PTT-20190812-WA0007.opus,
 * 00000012-AUDIO-2019-08-12-14-33-20.opus), which also settles whether the chat writes the day or
 * the month first; the time comes from the line.
 */

export type ChatVoice = {
  /** The file's name in the export. */
  file: string;
  /** Who sent it, as the chat names them. */
  from: string;
  /** "YYYY-MM-DDTHH:MM:SS" by the chat's clock, or null when the line couldn't be read. */
  sentAt: string | null;
};

/** One message of the chat, in order: its words and the file it carries, if any. */
export type ChatMessage = {
  i: number;
  from: string;
  at: string | null;
  text: string;
  file: string | null;
  media: "photo" | "voice" | "video" | "other" | null;
};

/** What a file in a chat export is, by its name. */
export function mediaOf(file: string): ChatMessage["media"] {
  if (VOICE_FILE.test(file)) return "voice";
  if (/\.(jpe?g|png|heic|heif)$/i.test(file)) return "photo";
  if (/\.(mp4|mov|m4v|3gp)$/i.test(file)) return "video";
  return "other";
}

export type ChatRead = {
  app: "whatsapp" | "telegram";
  /** The chat's name (a group, or the other person), when the export says it. */
  name: string | null;
  /** How many messages the chat has, and its first and last day ("YYYY-MM-DD"). */
  messages: number;
  first: string | null;
  last: string | null;
  voices: ChatVoice[];
  /** Every message, for reading the chat with the AI (components/import/ChatImport.tsx). */
  all: ChatMessage[];
};

/** The sound files a chat export may carry. */
export const VOICE_FILE = /\.(opus|ogg|m4a|mp3|aac|wav|webm)$/i;

// [12.08.19, 14:33:20] Ruth: …   12/08/2019, 14:33 - Ruth: …   8/12/19, 2:33 PM - Ruth: …
const HEADER =
  /^[‎‏‪-‮\s]*\[?(\d{1,4})[./-](\d{1,2})[./-](\d{1,4}),?\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:\s*([AaPp])\.?\s?[Mm]\.?)?\]?\s*[-–]?\s*([^:\n]{1,80}?):\s?(.*)$/;

const pad = (n: number) => String(n).padStart(2, "0");

/** The day a WhatsApp file's name holds, "YYYY-MM-DD", and its time when it has one. */
export function dayOfFile(name: string): { day: string; time: string | null } | null {
  let m = /(?:PTT|AUD|IMG|VID)-(\d{4})(\d{2})(\d{2})-WA\d+/i.exec(name);
  if (m) return { day: `${m[1]}-${m[2]}-${m[3]}`, time: null };
  m = /-(?:AUDIO|PHOTO|VIDEO)-(\d{4})-(\d{2})-(\d{2})-(\d{2})-(\d{2})-(\d{2})/i.exec(name);
  if (m) return { day: `${m[1]}-${m[2]}-${m[3]}`, time: `${m[4]}:${m[5]}:${m[6]}` };
  return null;
}

/** The chat's name from the export's own file name, in the languages WhatsApp writes it. */
export function chatNameOf(fileName: string): string | null {
  const base = fileName.replace(/\.(zip|txt)$/i, "").trim();
  const m = /WhatsApp[ -]?Chat\s*(?:-|–|with|mit|avec|con|met|com)?\s*(.+)$/i.exec(base) ?? /צ['׳]?אט\s+WhatsApp\s+עם\s+(.+)$/.exec(base) ?? /WhatsApp\s+עם\s+(.+)$/.exec(base);
  const name = m?.[1]?.trim();
  return name && name.length <= 80 ? name : null;
}

type Header = { a: number; b: number; c: number; h: number; mi: number; s: number; from: string; text: string };

function headerOf(line: string): Header | null {
  const m = HEADER.exec(line);
  if (!m) return null;
  let h = Number(m[4]);
  const half = m[7]?.toLowerCase();
  if (half === "p" && h < 12) h += 12;
  if (half === "a" && h === 12) h = 0;
  const from = m[8].replace(/[‎‏‪-‮]/g, "").trim();
  if (!from) return null;
  return { a: Number(m[1]), b: Number(m[2]), c: Number(m[3]), h, mi: Number(m[5]), s: m[6] ? Number(m[6]) : 0, from, text: m[9] };
}

/** Year, month, day of a header, once the chat's order (day first or month first) is known. */
function ymd(head: Header, dayFirst: boolean): [number, number, number] | null {
  let y: number, mo: number, d: number;
  if (head.a > 31) [y, mo, d] = [head.a, head.b, head.c];
  else [d, mo, y] = dayFirst ? [head.a, head.b, head.c] : [head.b, head.a, head.c];
  if (y < 100) y += 2000;
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2009 || y > 2100) return null;
  return [y, mo, d];
}

/**
 * The voice messages of a WhatsApp chat, with who sent them and when. `files` are the names of the
 * export's own files (only lines naming one of them count, in any language). Never throws.
 */
export function readWhatsAppChat(text: string, files: string[], name: string | null = null): ChatRead {
  const known = new Map(files.filter((file) => VOICE_FILE.test(file)).map((file) => [file.split("/").pop()!, file]));
  const anyFile = new Map(files.map((file) => [file.split("/").pop()!, file]));
  const heads: Header[] = [];
  const found: { head: Header; file: string }[] = [];
  /** Each message's file (any kind), and its words without the file's mention. */
  const attached = new Map<Header, string>();
  for (const line of text.split(/\r?\n/)) {
    const head = headerOf(line);
    if (!head) {
      // A message's next lines belong to it.
      const last = heads[heads.length - 1];
      if (last && line.trim()) last.text += `\n${line}`;
      continue;
    }
    heads.push(head);
    for (const token of head.text.match(/[\p{L}\p{N}_.@-]+\.[a-z0-9]{2,4}/giu) ?? []) {
      const file = anyFile.get(token);
      if (!file) continue;
      attached.set(head, file);
      if (known.has(token)) found.push({ head, file: known.get(token)! });
      break;
    }
  }
  // Day first or month first: a number over 12 says it; else the files' own dates; else day first.
  let dayFirst = true;
  const decided = heads.find((head) => head.a <= 31 && (head.a > 12 || head.b > 12));
  if (decided) dayFirst = decided.a > 12;
  else {
    for (const { head, file } of found) {
      const named = dayOfFile(file);
      if (!named || head.a > 31) continue;
      const [, mm, dd] = named.day.split("-").map(Number);
      if (head.a === dd && head.b === mm) break;
      if (head.a === mm && head.b === dd) {
        dayFirst = false;
        break;
      }
    }
  }
  const days = heads.flatMap((head) => {
    const date = ymd(head, dayFirst);
    return date ? [`${date[0]}-${pad(date[1])}-${pad(date[2])}`] : [];
  });
  const voices: ChatVoice[] = found.map(({ head, file }) => {
    const named = dayOfFile(file);
    const date = ymd(head, dayFirst);
    const day = named?.day ?? (date ? `${date[0]}-${pad(date[1])}-${pad(date[2])}` : null);
    const time = named?.time ?? (head.h < 24 && head.mi < 60 ? `${pad(head.h)}:${pad(head.mi)}:${pad(head.s)}` : null);
    return { file, from: head.from.slice(0, 80), sentAt: day && time ? `${day}T${time}` : day ? `${day}T12:00:00` : null };
  });
  const all: ChatMessage[] = heads.map((head, i) => {
    const date = ymd(head, dayFirst);
    const file = attached.get(head) ?? null;
    const named = file ? dayOfFile(file) : null;
    const day = named?.day ?? (date ? `${date[0]}-${pad(date[1])}-${pad(date[2])}` : null);
    const time = named?.time ?? `${pad(Math.min(head.h, 23))}:${pad(Math.min(head.mi, 59))}:${pad(head.s)}`;
    // The words without the file's mention ("<attached: …>", "… (file attached)").
    const words = file
      ? head.text
          .replace(/[\u200e\u200f]/g, "")
          .replace(/<[^<>]*>/g, "")
          .replace(file.split("/").pop()!, "")
          .replace(/^\s*\([^()]{0,40}\)/, "")
          .trim()
      : head.text.replace(/[\u200e\u200f]/g, "").trim();
    return { i, from: head.from.slice(0, 80), at: day ? `${day}T${time}` : null, text: words, file, media: file ? mediaOf(file) : null };
  });
  return { app: "whatsapp", name, messages: heads.length, first: days.length ? days.reduce((a, b) => (a < b ? a : b)) : null, last: days.length ? days.reduce((a, b) => (a > b ? a : b)) : null, voices, all };
}
