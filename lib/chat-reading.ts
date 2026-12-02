import type { ChatMessage } from "@/lib/import/whatsapp";

/**
 * Reading a chat for moments again, from where an earlier reading stopped (components/import/ChatImport.tsx).
 * `until` is the time of the last message in a moment already saved from this chat ("YYYY-MM-DDTHH:MM:SS").
 */

/**
 * The messages still to read: from the first one sent after `until` to the end. Messages without a
 * time after that point stay in; with no `until`, the whole chat.
 */
export function linesAfter<T extends Pick<ChatMessage, "at">>(lines: T[], until: string | null): T[] {
  if (!until) return lines;
  const start = lines.findIndex((line) => line.at !== null && line.at > until);
  return start < 0 ? [] : lines.slice(start);
}
