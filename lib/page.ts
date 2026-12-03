import "server-only";
import type { ThreadItem } from "@/lib/thread";
import { redirect } from "next/navigation";
import { requireMember, type Viewer } from "@/lib/auth";
import { getDb, type Db } from "@/lib/db/client";
import type { Settings } from "@/lib/db/schema";
import type { Lang } from "@/lib/dates";
import { messagesFor, viewerLang } from "@/lib/i18n";
import type { Messages } from "@/lib/i18n/messages";
import { getSettings } from "@/lib/memories";
import { setNamesLang } from "@/lib/local-names";
import { namesLater } from "@/lib/translate-run";
import { onlyCalm, type CalmAccess } from "@/lib/calm";
import { calmState } from "@/lib/calm-access";

export type PageContext = {
  db: Db;
  viewer: Viewer;
  settings: Settings;
  lang: Lang;
  t: Messages;
  /** The quiet selection (lib/calm.ts): whether it is on with something in it, and what this viewer may see. */
  calm: { ready: boolean; access: CalmAccess; preview: boolean };
};

/**
 * What every signed-in page needs. Before the place is set up, everything goes to /setup. While the
 * quiet selection is on, someone who may see only it (lib/calm.ts) is sent home from every page but
 * those that say `quiet` (the home page, their own settings, a memory of the selection).
 */
export async function pageContext(options: { quiet?: boolean } = {}): Promise<PageContext> {
  const viewer = await requireMember();
  const db = await getDb();
  const settings = await getSettings(db);
  if (!settings) redirect("/setup");
  const calm = await calmState(db, settings, viewer);
  if (onlyCalm(calm.ready, calm.access) && !options.quiet) redirect("/");
  const lang = await viewerLang(viewer.lang, settings.defaultLang);
  // Names of people and places in the reader's language (lib/local-names.ts); older ones filled in now and then.
  setNamesLang(lang);
  namesLater(null, false);
  return { db, viewer, settings, lang, t: messagesFor(lang), calm };
}

/**
 * The cards' words in the reader's language, where a translation is kept (no call while the page
 * waits); the missing ones are made after the page has gone out. Off ("?tr=0"): the originals.
 */
export async function maybeTranslated<T extends { id: string; title: string | null; text: string }>(
  db: Db,
  cards: T[],
  lang: Lang,
  on: boolean,
): Promise<T[]> {
  if (!on || cards.length === 0) return cards;
  const { applyToCards, cardRefs } = await import("@/lib/translate");
  const { keptTranslations } = await import("@/lib/translate-run");
  const kept = await keptTranslations(db, cardRefs(cards), lang, null);
  return applyToCards(cards, new Map(Object.entries(kept)));
}

/** A chat moment's messages with their photos' and voice messages' paths turned into addresses. */
export function threadWithUrls(thread: ThreadItem[] | null | undefined): ThreadItem[] | null {
  if (!thread) return null;
  return thread.map((item) => ({
    ...item,
    ...(item.photo ? { photo: { ...item.photo, full: mediaUrl(item.photo.full) ?? "", thumb: mediaUrl(item.photo.thumb) ?? "" } } : {}),
    ...(item.audio ? { audio: { ...item.audio, path: mediaUrl(item.audio.path) ?? "" } } : {}),
  }));
}

export function mediaUrl(path: string | null | undefined): string | null {
  return path ? `/media/${path}` : null;
}

/** A positive whole number from an address segment, or null. */
export function intParam(value: string, min: number, max: number): number | null {
  if (!/^\d{1,4}$/.test(value)) return null;
  const n = Number(value);
  return n >= min && n <= max ? n : null;
}
