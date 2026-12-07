import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { isAdmin } from "@/lib/auth";
import { TitleRow } from "@/components/BackButton";
import { ActivityFeed, type FeedEntry } from "@/components/activity/ActivityFeed";
import { activityFor, type ActivityEntry } from "@/lib/activity";
import { members } from "@/lib/db/schema";
import { pageContext } from "@/lib/page";

export async function generateMetadata() {
  const { t } = await pageContext();
  return { title: t.activity.title };
}

/**
 * "Updates", for admins (lib/activity.ts): what others did on the site in the last 30 days, and what
 * this admin did (what went onto the site from them, in batches with a way to see each; what waits in
 * "To review"; whom they invited and asked). Opening it clears the number on the bell in the top bar.
 */
export default async function ActivityPage() {
  const { db, viewer, settings, lang, t, calm } = await pageContext();
  if (!isAdmin(viewer)) notFound();
  const seen = (await db.select({ at: members.updatesSeenAt }).from(members).where(eq(members.id, viewer.id)).limit(1))[0]?.at ?? null;
  const { news, mine } = await activityFor(db, viewer, settings.calmOn && calm.ready);
  const plain = (list: ActivityEntry[]): FeedEntry[] => list.map((entry) => ({ ...entry, at: entry.at.toISOString() }));
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-8">
      <TitleRow title={t.activity.title} back={{ href: "/", label: t.common.back }} />
      <p className="mt-3 max-w-2xl text-soft">{t.activity.intro}</p>
      <ActivityFeed lang={lang} news={plain(news)} mine={plain(mine)} seenAt={seen ? seen.toISOString() : null} />
    </div>
  );
}
