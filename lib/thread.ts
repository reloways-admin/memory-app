/**
 * A moment from a chat (memories.kind "chat"): a short piece of conversation between the
 * remembered person and the one who brought it, with the photos and voice messages sent in it,
 * each kept as it was written. Shared by the browser and the server.
 */
export type ThreadItem = {
  /** When it was sent, "YYYY-MM-DDTHH:MM:SS" by the chat's clock. */
  at: string | null;
  /** Who sent it, as the chat names them. */
  from: string;
  /** Whether it is the remembered person's message. */
  own: boolean;
  text?: string;
  /** `memoryId`: the same photo is already a memory here: its files are that memory's, not the moment's own. */
  photo?: { full: string; thumb: string; width: number; height: number; memoryId?: string };
  audio?: { path: string; duration: number | null; peaks: number[] | null; transcript?: string | null };
};

/** Every stored file a moment holds, to delete them with it. */
export function threadFiles(thread: ThreadItem[] | null | undefined): string[] {
  return (thread ?? []).flatMap((item) => [item.photo && !item.photo.memoryId ? item.photo.full : null, item.photo && !item.photo.memoryId ? item.photo.thumb : null, item.audio?.path].filter((path): path is string => !!path));
}
