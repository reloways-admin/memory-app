import "server-only";
import type { ThreadItem } from "@/lib/thread";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { isDemo, isPublicDemo } from "@/lib/demo";
import { placeWritten, resetIfDue } from "@/lib/demo-reset";
import { requireMember, type Viewer } from "@/lib/auth";
import { getDb, type Db } from "@/lib/db/client";
import type { Settings } from "@/lib/db/schema";
import type { Lang } from "@/lib/dates";
import { messagesFor, viewerLang } from "@/lib/i18n";
import { isLang } from "@/lib/i18n/messages";
import type { Messages } from "@/lib/i18n/messages";
import { getSettings } from "@/lib/memories";
import { setNamesLang } from "@/lib/local-names";
import { namesLater } from "@/lib/translate-run";
import { onlyCalm, type CalmAccess } from "@/lib/calm";
import { calmState } from "@/lib/calm-access";
import { rememberSeenLang } from "@/lib/seen-lang";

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
  let settings = await getSettings(db);
  // The public demo writes its place's row last when it resets (lib/demo-reset.ts): a few seconds' wait, only there.
  if (!settings && isPublicDemo() && (await placeWritten(db, 4000))) settings = await getSettings(db);
  if (!settings) redirect(isDemo() ? "/demo" : "/setup");
  // The public demo goes back to its first state an hour after the last time, after this page has gone out (lib/demo-reset.ts).
  if (isPublicDemo()) after(() => resetIfDue(db).catch(() => undefined));
  const calm = await calmState(db, settings, viewer);
  if (onlyCalm(calm.ready, calm.access) && !options.quiet) redirect("/");
  const lang = await viewerLang(viewer.lang, settings.defaultLang);
  // Someone who never chose a language: their emails come in the one shown now (lib/seen-lang.ts), after the page has gone out.
  if (!isLang(viewer.lang) && !isDemo()) after(() => rememberSeenLang(db, viewer.id, lang).catch(() => undefined));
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
  const { applyToCards, cardRefs, cardSources } = await import("@/lib/translate");
  const { keptTranslations } = await import("@/lib/translate-run");
  // Their words are here already: only the kept translations are read.
  const kept = await keptTranslations(db, cardRefs(cards), lang, null, cardSources(cards));
  return applyToCards(cards, new Map(Object.entries(kept)), lang);
}

/**
 * A chat moment's messages with their photos' and voice messages' paths turned into addresses. A photo
 * in `unseen` (hidden from this reader: lib/calm-access.ts hiddenFor) is left out; its message keeps
 * its place, so translations by position still match (components/ChatThread.tsx skips it when empty).
 */
export function threadWithUrls(thread: ThreadItem[] | null | undefined, unseen?: Set<string>): ThreadItem[] | null {
  if (!thread) return null;
  return thread.map(({ photo, ...item }) => ({
    ...item,
    ...(photo && !(photo.memoryId && unseen?.has(photo.memoryId)) ? { photo: { ...photo, full: mediaUrl(photo.full) ?? "", thumb: mediaUrl(photo.thumb) ?? "" } } : {}),
    ...(item.audio ? { audio: { ...item.audio, path: mediaUrl(item.audio.path) ?? "" } } : {}),
  }));
}

/** The photo chosen for invitations at its own address that opens without signing in (app/p/[file]), or null. */
export function invitePhotoUrl(invitePhoto: string | null | undefined): string | null {
  const id = invitePhoto?.match(/^m\/([a-z0-9]{8,20})\/invite\.jpg$/)?.[1];
  return id ? `/p/${id}.jpg` : null;
}

export function mediaUrl(path: string | null | undefined): string | null {
  return path ? `/media/${path}` : null;
}

/**
 * The picture shown for a person (lib/portrait.ts): one picked for them by hand first, then their
 * own photo as a member, then the close-up the site cut around their face, then the newest photo
 * they are in; none (their initial is shown).
 */
export function personPictureUrl(person: { face: string | null; portrait: string | null; portraitManual: boolean; thumb: string | null }): string | null {
  if (person.portrait && person.portraitManual) return mediaUrl(person.portrait);
  return person.face ?? mediaUrl(person.portrait) ?? mediaUrl(person.thumb);
}

/** A positive whole number from an address segment, or null. */
export function intParam(value: string, min: number, max: number): number | null {
  if (!/^\d{1,4}$/.test(value)) return null;
  const n = Number(value);
  return n >= min && n <= max ? n : null;
}
