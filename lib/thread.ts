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

/** What the pictures beside a chat's messages are chosen from (components/ChatThread.tsx). */
export type ChatFaces = {
  /** The remembered person's photo (the one chosen for invitations), or null: their initial. */
  own: string | null;
  /** The members here, with their photo when they have one. */
  members: { name: string; face: string | null }[];
};

const plain = (name: string) =>
  name
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N} ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * The picture beside each sender's messages (null: the first letter of their name). The
 * remembered person's messages get their photo. A chat of two came from the phone of the other
 * one in it, so they get the photo of whoever brought it; in a group, a sender gets the photo of
 * the member of the same name (the whole name, or the first name when only one member has it).
 */
export function senderFaces(thread: ThreadItem[], faces: ChatFaces, broughtBy: { face: string | null } | null): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const item of thread) if (item.own) out[item.from] = faces.own;
  const others = [...new Set(thread.filter((item) => !item.own).map((item) => item.from))];
  const members = faces.members.map((member) => ({ whole: plain(member.name), first: plain(member.name).split(" ")[0], face: member.face }));
  for (const from of others) {
    if (others.length === 1 && broughtBy) {
      out[from] = broughtBy.face;
      continue;
    }
    const whole = plain(from);
    const byFirst = members.filter((member) => member.first && member.first === whole.split(" ")[0]);
    const same = members.find((member) => member.whole && member.whole === whole) ?? (byFirst.length === 1 ? byFirst[0] : undefined);
    out[from] = same?.face ?? null;
  }
  return out;
}
