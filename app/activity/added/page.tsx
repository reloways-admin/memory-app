import { notFound } from "next/navigation";
import { and, asc, eq, gte, lt } from "drizzle-orm";
import { isAdmin } from "@/lib/auth";
import { TitleRow } from "@/components/BackButton";
import { MemoryTile } from "@/components/MemoryTile";
import { When } from "@/components/activity/When";
import { members, memories } from "@/lib/db/schema";
import { localMemberName } from "@/lib/local-names";
import { loadCards } from "@/lib/memories";
import { maybeTranslated, pageContext } from "@/lib/page";

export async function generateMetadata() {
  const { t } = await pageContext();
  return { title: t.activity.batchTitle };
}

const DAY = 86_400_000;

/**
 * One batch from "Updates" (app/activity): the memories one member added (or approved) together, in
 * the order they went in. For admins; hidden ones too, as on "Mine".
 */
export default async function AddedTogether({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { db, viewer, lang, t } = await pageContext();
  if (!isAdmin(viewer)) notFound();
  const params = await searchParams;
  const by = typeof params.by === "string" && /^[a-z0-9]{1,40}$/i.test(params.by) ? params.by : null;
  const from = typeof params.from === "string" ? new Date(params.from) : null;
  const to = typeof params.to === "string" ? new Date(params.to) : null;
  if (!by || !from || !to || Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to <= from || to.getTime() - from.getTime() > 7 * DAY) notFound();
  const [author] = await db.select({ name: localMemberName() }).from(members).where(eq(members.id, by)).limit(1);
  const cards = await loadCards(db, and(eq(memories.authorId, by), gte(memories.createdAt, from), lt(memories.createdAt, to)), [asc(memories.createdAt), asc(memories.id)], undefined, true).then(
    (list) => maybeTranslated(db, list, lang, true),
  );
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-8">
      <TitleRow title={t.activity.batchTitle} back={{ href: "/activity", label: t.activity.title }} />
      <p className="mt-3 text-soft">
        {t.activity.batchIntro(cards.length, author?.name ?? "—")} · <When lang={lang} from={from.toISOString()} to={new Date(to.getTime() - 1000).toISOString()} />
      </p>
      {cards.length === 0 ? (
        <p className="mt-8 text-soft">{t.activity.batchEmpty}</p>
      ) : (
        <div className="masonry mt-8">
          {cards.map((card) => (
            <MemoryTile key={card.id} card={card} lang={lang} showDate />
          ))}
        </div>
      )}
    </div>
  );
}
