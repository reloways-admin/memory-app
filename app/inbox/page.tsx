import { pageContext, mediaUrl } from "@/lib/page";
import { aiEnabled } from "@/lib/ai";
import { inboxCounts, myInbox } from "@/app/import-actions";
import { InboxReview, type InboxItem } from "@/components/import/InboxReview";
import { similarGroups } from "@/lib/import/similar";
import { TitleRow } from "@/components/BackButton";

export const metadata = { title: "✓" };
export const maxDuration = 120;

/** My photos waiting to be looked over before the family sees them. */
export default async function InboxPage() {
  const { lang, t } = await pageContext();
  const [rows, counts] = await Promise.all([myInbox(), inboxCounts()]);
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
  }));
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <TitleRow title={t.import.reviewTitle} back={{ href: "/import", label: t.common.back }} />
      <p className="mt-3 max-w-2xl text-soft">{t.import.reviewIntro}</p>
      <InboxReview lang={lang} items={items} unsorted={counts.unsorted} aiOn={aiEnabled()} />
    </div>
  );
}
