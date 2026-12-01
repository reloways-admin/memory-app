import { pageContext, mediaUrl } from "@/lib/page";
import { aiEnabled } from "@/lib/ai";
import { geoProvider } from "@/lib/geo";
import { inboxCounts, myInbox } from "@/app/import-actions";
import { InboxReview, type InboxItem } from "@/components/import/InboxReview";
import { similarGroups } from "@/lib/import/similar";
import { TitleRow } from "@/components/BackButton";
import { places } from "@/lib/db/schema";

export const metadata = { title: "✓" };
export const maxDuration = 120;

/** My photos waiting to be looked over before the family sees them. */
export default async function InboxPage() {
  const { db, lang, t } = await pageContext();
  const [rows, counts, known] = await Promise.all([myInbox(), inboxCounts(), db.select({ name: places.name, names: places.names }).from(places).limit(500)]);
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
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <TitleRow title={t.import.reviewTitle} back={{ href: "/import", label: t.common.back }} />
      <p className="mt-3 max-w-2xl text-soft">{t.import.reviewIntro}</p>
      <InboxReview lang={lang} items={items} unsorted={counts.unsorted} unplaced={counts.unplaced} unspotted={counts.unspotted} placeOptions={placeOptions} aiOn={aiEnabled()} geoOn={geoProvider() !== null} />
    </div>
  );
}
