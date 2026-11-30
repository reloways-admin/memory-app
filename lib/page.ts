import "server-only";
import { redirect } from "next/navigation";
import { requireMember, type Viewer } from "@/lib/auth";
import { getDb, type Db } from "@/lib/db/client";
import type { Settings } from "@/lib/db/schema";
import type { Lang } from "@/lib/dates";
import { messagesFor, viewerLang } from "@/lib/i18n";
import type { Messages } from "@/lib/i18n/messages";
import { getSettings } from "@/lib/memories";

export type PageContext = {
  db: Db;
  viewer: Viewer;
  settings: Settings;
  lang: Lang;
  t: Messages;
};

/** What every signed-in page needs. Before the place is set up, everything goes to /setup. */
export async function pageContext(): Promise<PageContext> {
  const viewer = await requireMember();
  const db = await getDb();
  const settings = await getSettings(db);
  if (!settings) redirect("/setup");
  const lang = await viewerLang(viewer.lang, settings.defaultLang);
  return { db, viewer, settings, lang, t: messagesFor(lang) };
}

/** On "?tr=1", the cards' words in the viewer's language, from kept translations (no call). */
export async function maybeTranslated<T extends { id: string; title: string | null; text: string }>(
  db: Db,
  cards: T[],
  lang: Lang,
  on: boolean,
): Promise<T[]> {
  if (!on || cards.length === 0) return cards;
  const { applyToCards, cachedTranslations, cardRefs } = await import("@/lib/translate");
  return applyToCards(cards, await cachedTranslations(db, cardRefs(cards), lang));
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
