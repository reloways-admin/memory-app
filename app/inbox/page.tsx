import { pageContext, mediaUrl } from "@/lib/page";
import { aiEnabled } from "@/lib/ai";
import { geoProvider } from "@/lib/geo";
import { inboxCounts, myInbox } from "@/app/import-actions";
import { InboxReview, type InboxItem } from "@/components/import/InboxReview";
import { similarGroups } from "@/lib/import/similar";
import { TitleRow } from "@/components/BackButton";
import { eventTitles, memories, places } from "@/lib/db/schema";
import { and, isNotNull, sql } from "drizzle-orm";
import { formatDayRange } from "@/lib/dates";
import { countryCounts, countryName, findTrips, homeCountry } from "@/lib/trips";
import type { TripSuggestion } from "@/components/import/TripsSection";
import { myVoiceInbox } from "@/app/voice-actions";
import { VoiceReview, type VoiceItem } from "@/components/import/VoiceReview";
import { nameFor } from "@/lib/names";
import { transcriptionAvailable } from "@/lib/ai/transcribe";
import { myMomentInbox } from "@/app/moment-actions";
import { MomentReview, type MomentItem } from "@/components/import/MomentReview";
import { threadWithUrls } from "@/lib/page";
import { chatFaces } from "@/lib/chat-faces";
import { senderFaces } from "@/lib/thread";
import { faceUrl } from "@/lib/face";
import { myLinkInbox } from "@/app/link-actions";
import { myEventInbox } from "@/app/connect-actions";
import { EventReview, type EventItem } from "@/components/import/EventReview";
import { LinkReview, type LinkItem } from "@/components/import/LinkReview";
import { holidaySetsOf, holidaySuggestions } from "@/lib/holiday-data";
import { isAdmin } from "@/lib/auth";

export const metadata = { title: "✓" };
export const maxDuration = 120;

/** My photos waiting to be looked over before the family sees them. */
export default async function InboxPage() {
  const { db, settings, lang, t, viewer } = await pageContext();
  const country = sql<string | null>`${memories.spot} ->> 'country'`;
  const [rows, counts, known, keptCountries, tripMarks, voiceRows, momentRows, linkRows, eventRows] = await Promise.all([
    myInbox(),
    inboxCounts(),
    db.select({ name: places.name, names: places.names }).from(places).limit(500),
    db
      .select({ country, n: sql<number>`count(*)::int` })
      .from(memories)
      .where(and(isNotNull(memories.spot), sql`${memories.spot} ->> 'country' is not null`))
      .groupBy(country),
    db.select({ day: eventTitles.day, title: eventTitles.title, names: eventTitles.names, kind: eventTitles.kind }).from(eventTitles).where(isNotNull(eventTitles.kind)),
    myVoiceInbox(),
    myMomentInbox(),
    myLinkInbox(),
    myEventInbox(),
  ]);
  const events: EventItem[] = eventRows.map((row) => ({
    id: row.id,
    fromDay: row.fromDay,
    toDay: row.toDay,
    name: row.name,
    kind: row.kind,
    why: row.why,
    place: row.place,
    asked: row.asked,
    chatApp: row.chatApp,
    chatName: row.chatName,
    photos: (() => {
      const shown = row.photos.thumbs.flatMap((thumb, i) => (mediaUrl(thumb) ? [{ thumb: mediaUrl(thumb)!, id: row.photos.ids[i] }] : []));
      return { count: row.photos.count, authors: row.photos.authors, thumbs: shown.map((photo) => photo.thumb), ids: shown.map((photo) => photo.id) };
    })(),
  }));
  const links: LinkItem[] = linkRows.map((row) => ({
    id: row.id,
    thumb: mediaUrl(row.thumb),
    now: row.now,
    date: row.date,
    approx: row.approx,
    dateBasis: row.dateBasis,
    words: row.words,
    place: row.place,
    why: row.why,
    sentAt: row.sentAt ? row.sentAt.toISOString().slice(0, 19) : null,
    sender: row.sender,
    chatApp: row.chatApp,
    chatName: row.chatName,
  }));
  // The photo beside each sender: his own, the members', and mine (I brought these chats).
  const faces = momentRows.length ? await chatFaces(db, settings) : null;
  const moments: MomentItem[] = momentRows.map((row) => ({
    id: row.id,
    title: row.title,
    why: row.why,
    care: row.care,
    chatApp: row.chatApp,
    chatName: row.chatName,
    sentAt: row.sentAt ? row.sentAt.toISOString().slice(0, 19) : null,
    thread: threadWithUrls(row.thread) ?? [],
    faces: faces ? senderFaces(row.thread ?? [], faces, { face: faceUrl(viewer) }) : undefined,
  }));
  // Voice messages from chats wait in their own list (components/import/VoiceReview.tsx): none of the photos' steps.
  const voices: VoiceItem[] = voiceRows.map((row) => ({
    id: row.id,
    src: mediaUrl(row.audioPath) ?? "",
    peaks: row.peaks,
    duration: row.duration,
    ownVoice: row.ownVoice,
    speaker: row.speaker,
    chatApp: row.chatApp,
    chatName: row.chatName,
    sentAt: row.sentAt ? row.sentAt.toISOString().slice(0, 19) : null,
    title: row.words,
    transcript: row.transcript,
  }));
  // Names to choose from when setting a place: the album's places and those suggested here, in my language.
  const placeOptions = [
    ...new Set([
      ...known.map((place) => place.names?.[lang] || place.name),
      ...rows.flatMap((row) => (row.place ? [row.placeNames?.[lang] || row.place] : [])),
    ]),
  ].sort((a, b) => a.localeCompare(b, lang));
  // Near-identical photos, and the best of each (lib/import/similar.ts).
  const similar = similarGroups(
    rows.map((row, order) => ({
      id: row.id,
      phash: row.phash,
      time: row.takenAt ? row.takenAt.getTime() : null,
      order,
      quality: row.quality,
      bytes: row.bytes,
      video: row.kind === "video",
    })),
  );
  const items: InboxItem[] = rows.map((row) => ({
    id: row.id,
    thumb: mediaUrl(row.thumbPath) ?? "",
    date: row.date,
    approx: row.approx,
    dateSource: (row.dateSource as InboxItem["dateSource"]) ?? null,
    words: row.words,
    chatText: row.chatText,
    chatFrom: row.chatFrom,
    flag: (row.flag as InboxItem["flag"]) ?? null,
    care: (row.care as InboxItem["care"]) ?? null,
    careReason: row.careReason,
    held: row.held,
    checked: row.aiDone,
    reprint: row.reprint,
    insideYear: row.insideYear,
    clip: !!row.clipPath,
    video: row.kind === "video" ? (row.duration ?? 0) : null,
    full: mediaUrl(row.fullPath) ?? mediaUrl(row.thumbPath) ?? "",
    clipUrl: mediaUrl(row.clipPath),
    videoUrl: row.kind === "video" ? mediaUrl(row.videoPath) : null,
    group: similar.get(row.id)?.group ?? null,
    best: similar.get(row.id)?.best ?? false,
    groupSize: similar.get(row.id)?.size ?? 0,
    // The camera's clock is kept as wall time in UTC (app/import-actions.ts).
    cameraDay: row.takenAt ? row.takenAt.toISOString().slice(0, 10) : null,
    place: row.place ? row.placeNames?.[lang] || row.place : null,
    placeBasis: (row.placeBasis as InboxItem["placeBasis"]) ?? null,
    spot: row.spot ?? null,
    chosen: row.chosen,
  }));
  // Days away from home (lib/trips.ts): home is where most photos were taken, those kept and these.
  const counted = countryCounts(rows.map((row) => ({ country: row.spot?.country ?? null })));
  for (const row of keptCountries) if (row.country) counted.set(row.country, (counted.get(row.country) ?? 0) + row.n);
  const home = homeCountry(counted);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const month = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(lang, { timeZone: "UTC", ...options }).format(new Date(`${day}T12:00:00Z`));
  const trips: TripSuggestion[] = findTrips(
    rows.map((row) => ({ id: row.id, day: row.date && /^\d{4}-\d{2}-\d{2}$/.test(row.date) ? row.date : null, country: row.spot?.country ?? null })),
    home,
  ).map((trip) => {
    const list = trip.ids.flatMap((id) => byId.get(id) ?? []).sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || (a.takenAt?.getTime() ?? 0) - (b.takenAt?.getTime() ?? 0));
    // Its name: the place most of its photos are at (or two), else its country; and its months.
    const placesIn = new Map<string, number>();
    for (const row of list) {
      const name = row.place ? row.placeNames?.[lang] || row.place : null;
      if (name) placesIn.set(name, (placesIn.get(name) ?? 0) + 1);
    }
    const [first, second] = [...placesIn.entries()].sort((a, b) => b[1] - a[1]);
    const where =
      first && first[1] * 2 >= list.length
        ? first[0]
        : first && second && (first[1] + second[1]) * 4 >= list.length * 3
          ? `${first[0]}${t.import.trips.and}${second[0]}`
          : countryName(trip.countries[0], lang);
    const when =
      trip.from.slice(0, 7) === trip.to.slice(0, 7)
        ? month(trip.from, { month: "long", year: "numeric" })
        : trip.from.slice(0, 4) === trip.to.slice(0, 4)
          ? `${month(trip.from, { month: "long" })}–${month(trip.to, { month: "long", year: "numeric" })}`
          : `${month(trip.from, { month: "long", year: "numeric" })} – ${month(trip.to, { month: "long", year: "numeric" })}`;
    const mark = tripMarks.find((row) => row.day >= trip.from && row.day <= trip.to);
    return {
      day: mark?.day ?? trip.from,
      range: formatDayRange(trip.from, trip.to, lang),
      count: list.length,
      thumbs: list.slice(0, 6).flatMap((row) => mediaUrl(row.thumbPath) ?? []),
      suggested: `${where} · ${when}`,
      saved: mark?.kind === "trip" ? { kind: "trip", name: mark.names?.[lang] || mark.title } : mark?.kind === "not_trip" ? { kind: "not_trip" } : null,
    };
  });

  // Holidays and the family's own days among the waiting photos (lib/holidays.ts): days already in a trip are left to it.
  const tripDays = findTrips(
    rows.map((row) => ({ id: row.id, day: row.date && /^\d{4}-\d{2}-\d{2}$/.test(row.date) ? row.date : null, country: row.spot?.country ?? null })),
    home,
  );
  const holidays = await holidaySuggestions(
    db,
    settings,
    rows.map((row) => ({ id: row.id, day: row.date && /^\d{4}-\d{2}-\d{2}$/.test(row.date) ? row.date : null, thumb: mediaUrl(row.thumbPath) })),
    { lang, withSaved: true, taken: (day) => tripDays.some((trip) => day >= trip.from && day <= trip.to) },
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <TitleRow title={t.import.reviewTitle} back={{ href: "/import", label: t.common.back }} />
      <p className="mt-3 max-w-2xl text-soft">{t.import.reviewIntro}</p>
      <EventReview lang={lang} items={events} />
      <LinkReview lang={lang} items={links} />
      <MomentReview lang={lang} items={moments} />
      <VoiceReview lang={lang} name={nameFor(settings, lang)} items={voices} transcribeOn={transcriptionAvailable()} />
      {(items.length > 0 || (voices.length === 0 && moments.length === 0 && links.length === 0 && events.length === 0)) && <InboxReview lang={lang} items={items} unsorted={counts.unsorted} unplaced={counts.unplaced} unspotted={counts.unspotted} placeOptions={placeOptions} aiOn={aiEnabled()} geoOn={geoProvider() !== null} trips={trips} home={home ? countryName(home, lang) : ""} holidays={holidays} holidaySets={holidaySetsOf(settings)} canChooseSets={isAdmin(viewer)} />}
    </div>
  );
}
