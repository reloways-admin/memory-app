import "server-only";
import { after } from "next/server";
import { asc, eq, type SQL } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb, type Db } from "@/lib/db/client";
import { comments, eventTitles, hearts, members, people, places } from "@/lib/db/schema";
import { faceUrl } from "@/lib/face";
import { cardPortrait } from "@/lib/member-face";
import { localMemberName } from "@/lib/local-names";
import type { Lang } from "@/lib/dates";
import { isLang } from "@/lib/i18n/messages";
import { getSettings, loadCards } from "@/lib/memories";
import { maybeTranslated, mediaUrl } from "@/lib/page";
import { keptTranslations } from "@/lib/translate-run";
import { googleMapsUrl } from "@/lib/maps";
import { spotLabel } from "@/lib/geo-shape";
import { parseVideoUrl } from "@/lib/video";
import { findEvents, keptTitle } from "@/lib/events";
import { countryName } from "@/lib/trips";
import { holidaysIn, ownDayIn } from "@/lib/holidays";
import { holidaySetsOf, ownDaysOf } from "@/lib/holiday-data";
import { pickResponders, THREAD_SHOWN, type EventTitle, type TimeItem, type TimeLevel } from "@/lib/time-item";
import { threadRefs } from "@/lib/translate";
import type { ThreadItem } from "@/lib/thread";
import { threadWithUrls } from "@/lib/page";
import { hiddenFor, threadPhotoIds } from "@/lib/calm-access";
import type { Viewer } from "@/lib/auth";
import { readerBlock } from "@/lib/bilingual";
import { noteTone, type NoteRow } from "@/lib/wall";

/** The zoom the reader last chose (components/TimeCanvas.tsx keeps it in a cookie), so a page drawn again opens at it. */
export const ZOOM_COOKIE = "memory_zoom";

export async function savedZoom(): Promise<TimeLevel> {
  const value = Number((await cookies()).get(ZOOM_COOKIE)?.value);
  return value === 0 || value === 1 || value === 2 || value === 3 ? value : 1;
}

/**
 * Every memory for the timeline, in the reader's language where a translation is kept (the
 * missing ones are made after the page has gone out), with what its sheet shows: the people, the
 * place with Google Maps, who added it, the hearts by name and the number of comments. With them,
 * the names kept for days that belong together (lib/events.ts).
 */
export async function timeItems(
  db: Db,
  lang: Lang,
  /** Only these memories (the selection: lib/calm-access.ts), with hidden ones when the query allows them. */
  only?: { where: SQL; withHidden?: boolean },
  /** Who reads: a photo inside a chat moment that is hidden from them is left out (lib/calm-access.ts hiddenFor). */
  viewer?: Viewer,
): Promise<{ items: TimeItem[]; titles: Record<string, EventTitle> }> {
  const answerer = { id: members.id, name: localMemberName(), photo: members.photo, picture: members.picture, portrait: cardPortrait };
  const [cards, heartRows, commentRows, titleRows] = await Promise.all([
    loadCards(db, only?.where, undefined, undefined, only?.withHidden ?? false).then((list) => maybeTranslated(db, list, lang, true)),
    db
      .select({ memoryId: hearts.memoryId, at: hearts.createdAt, ...answerer })
      .from(hearts)
      .innerJoin(members, eq(members.id, hearts.memberId))
      .orderBy(asc(hearts.createdAt)),
    // Who commented, for the faces on the cards: never a personal comment (the card is the same for every reader).
    db
      .select({ memoryId: comments.memoryId, at: comments.createdAt, ...answerer })
      .from(comments)
      .innerJoin(members, eq(members.id, comments.memberId))
      .where(eq(comments.personal, false)),
    db.select({ day: eventTitles.day, title: eventTitles.title, names: eventTitles.names, kind: eventTitles.kind, source: eventTitles.source, until: eventTitles.until }).from(eventTitles),
  ]);
  // What is said in recordings, in the reader's language where kept (the missing ones are made after the page).
  const spoken = await keptTranslations(
    db,
    cards.filter((card) => card.transcript?.trim()).map((card) => ({ kind: "memory.transcript" as const, id: card.id })),
    lang,
    null,
  );
  // The first messages of each chat moment (all the timeline shows), in the reader's language where kept.
  const said = await keptTranslations(
    db,
    cards.filter((card) => card.kind === "chat").flatMap((card) => threadRefs(card.id, card.thread, THREAD_SHOWN)),
    lang,
    null,
  );
  const unseen = viewer ? await hiddenFor(db, viewer, threadPhotoIds(cards.filter((card) => card.kind === "chat").map((card) => card.thread))) : undefined;
  const inMyLanguage = (id: string, thread: ThreadItem[] | null): ThreadItem[] | null =>
    thread?.map((message, index) => (message.text && said[`memory.message:${id}-${index}`] ? { ...message, text: said[`memory.message:${id}-${index}`] } : message)) ?? null;
  const heartsOf = new Map<string, { id: string; name: string }[]>();
  for (const row of heartRows) heartsOf.set(row.memoryId, [...(heartsOf.get(row.memoryId) ?? []), { id: row.id, name: row.name }]);
  const answersOf = new Map<string, { id: string; name: string; face: string | null; at: Date }[]>();
  for (const row of [...heartRows, ...commentRows]) {
    const answer = { id: row.id, name: row.name, face: faceUrl({ photo: row.photo, picture: row.picture, portrait: row.portrait }), at: row.at };
    answersOf.set(row.memoryId, [...(answersOf.get(row.memoryId) ?? []), answer]);
  }

  const items: TimeItem[] = cards.map((card) => {
    const video = card.kind === "video" ? parseVideoUrl(card.videoUrl) : null;
    return {
      id: card.id,
      memoryId: card.id,
      kind: card.kind,
      title: card.title,
      text: card.text,
      precision: card.precision,
      approx: card.approx,
      year: card.year,
      month: card.month,
      day: card.day,
      takenAt: card.takenAt?.toISOString() ?? null,
      // A kept video has its own frame; a linked one, its service's still.
      thumb: card.kind === "photo" || card.videoPath ? mediaUrl(card.thumbPath) : (video?.thumbUrl ?? null),
      full: card.kind === "photo" || card.videoPath ? mediaUrl(card.fullPath ?? card.thumbPath) : (video?.thumbUrl ?? null),
      clip: card.kind === "photo" ? mediaUrl(card.clipPath) : null,
      video: card.kind === "video" ? mediaUrl(card.videoPath) : null,
      audio: card.kind === "audio" ? mediaUrl(card.audioPath) : null,
      peaks: card.peaks,
      duration: card.duration,
      ownVoice: card.ownVoice,
      chat: card.chatApp ? { app: card.chatApp, name: card.chatName, speaker: card.speaker } : null,
      transcript: card.transcript,
      transcriptTr: spoken[`memory.transcript:${card.id}`] && spoken[`memory.transcript:${card.id}`] !== card.transcript ? spoken[`memory.transcript:${card.id}`] : null,
      thread: threadWithUrls(inMyLanguage(card.id, card.thread), unseen),
      ratio: card.width && card.height ? card.width / card.height : card.kind === "video" ? 16 / 9 : 1,
      people: card.people,
      place:
        card.placeName || card.spot
          ? {
              name: card.placeName ?? card.spot?.city ?? card.spot?.name ?? spotLabel(card.spot!),
              maps: card.spot?.url ?? googleMapsUrl({ lat: card.lat, lng: card.lng, name: card.placeOriginal ?? card.placeName ?? "" }),
              exact: card.spot ? spotLabel(card.spot) : null,
            }
          : null,
      country: card.spot?.country ?? null,
      author: card.authorId && card.authorName ? { id: card.authorId, name: card.authorName, face: card.authorFace } : null,
      hearts: heartsOf.get(card.id) ?? [],
      comments: card.comments,
      hearted: heartsOf.has(card.id),
      responders: pickResponders(answersOf.get(card.id) ?? []),
      sim: false,
    };
  });
  const titles = Object.fromEntries(titleRows.map((row) => [row.day, { title: row.title, names: row.names, kind: row.kind, source: row.source, until: row.until }]));
  return { items, titles };
}

let lastNaming = 0;

/**
 * Groups of days without a name get one from the AI, after the page has gone out: at most once
 * every ten minutes, a dozen groups at a time, from the words under their memories. Nothing is
 * called when the AI isn't connected; the groups are then called by their place or dates.
 */
export function eventNamesLater(items: TimeItem[], titles: Record<string, EventTitle>, memberId: string | null): void {
  const now = Date.now();
  if (now - lastNaming < 10 * 60_000) return;
  const unnamed = findEvents(items, titles).filter((event) => !keptTitle(event, titles)).slice(0, 12);
  if (unnamed.length === 0) return;
  lastNaming = now;
  after(async () => {
    try {
      const { aiEnabled, nameEvents } = await import("@/lib/ai");
      if (!aiEnabled()) return;
      const db = await getDb();
      const [settings, ppl, plc] = await Promise.all([
        getSettings(db),
        db.select({ name: people.name }).from(people),
        db.select({ name: places.name }).from(places),
      ]);
      if (!settings) return;
      const byId = new Map(items.map((item) => [item.id, item]));
      // The holidays and the family's own days within each group, so a name can say so ("Christmas at home").
      const sets = holidaySetsOf(settings);
      const own = await ownDaysOf(db, settings);
      const holidaysFor = (from: string, to: string) => {
        const years = [...new Set([Number(from.slice(0, 4)) - 1, Number(from.slice(0, 4)), Number(to.slice(0, 4))])];
        const all = years.flatMap((year) => [...holidaysIn(year, sets), ...own.map((day) => ownDayIn(year, day))]);
        return [...new Set(all.filter((holiday) => holiday.from <= to && holiday.to >= from).map((holiday) => holiday.names.en))];
      };
      const named = await nameEvents(
        db,
        unnamed.map((event) => ({
          key: event.key,
          from: event.from,
          to: event.to,
          // A trip away is named by its place, or else by its country.
          place: event.place ?? (event.countries[0] ? countryName(event.countries[0], "en") : null),
          words: event.ids.map((id) => byId.get(id)).flatMap((item) => (item ? [[item.title, item.text].filter(Boolean).join(". ")] : [])).filter(Boolean),
          holidays: holidaysFor(event.from, event.to),
        })),
        { name: settings.name, born: settings.born, died: settings.died, people: ppl.map((row) => row.name), places: plc.map((row) => row.name) },
        memberId,
      );
      for (const { key, names } of named) {
        await db
          .insert(eventTitles)
          .values({ day: key, title: (isLang(settings.defaultLang) ? names[settings.defaultLang] : null) ?? names.en, names, source: "ai" })
          .onConflictDoNothing();
      }
      // Groups the AI found no name for are remembered as tried (an empty name), so they aren't
      // asked about again and again; they keep their place or dates until someone names them.
      const answered = new Set(named.map((item) => item.key));
      for (const event of unnamed) {
        if (!answered.has(event.key)) await db.insert(eventTitles).values({ day: event.key, title: "", names: {}, source: "none" }).onConflictDoNothing();
      }
    } catch (error) {
      console.error("[events] naming failed:", error instanceof Error ? error.message : "unknown");
    }
  });
}

/**
 * The notes written to them (the wall, lib/wall.ts) as timeline items, on the day each was written:
 * the reader's own part of one written in two languages (lib/bilingual.ts), else its kept
 * translation, else its words. Each opens where the wall shows it (`hrefOf`).
 */
export function noteItems(rows: NoteRow[], lang: Lang, kept: Record<string, string>, hrefOf: (id: string) => string): TimeItem[] {
  return rows.map((note) => {
    const at = note.createdAt;
    return {
      id: `note-${note.id}`,
      memoryId: `note-${note.id}`,
      kind: "note",
      title: null,
      text: readerBlock(note.text, lang) ?? kept[`note:${note.id}`] ?? note.text,
      precision: "day",
      approx: false,
      year: at.getUTCFullYear(),
      month: at.getUTCMonth() + 1,
      day: at.getUTCDate(),
      takenAt: at.toISOString(),
      thumb: null,
      full: null,
      clip: null,
      video: null,
      audio: null,
      peaks: null,
      duration: null,
      ownVoice: false,
      chat: null,
      transcript: null,
      transcriptTr: null,
      thread: null,
      ratio: 1,
      people: [],
      place: null,
      author: note.memberId ? { id: note.memberId, name: note.memberName ?? "", face: note.memberFace } : null,
      hearts: [],
      comments: 0,
      sim: false,
      href: hrefOf(note.id),
      tone: noteTone(note.id),
    } satisfies TimeItem;
  });
}
