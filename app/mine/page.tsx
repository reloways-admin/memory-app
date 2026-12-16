import Link from "next/link";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { isAdmin } from "@/lib/auth";
import { HiddenItemActions } from "@/components/HiddenControls";
import { TitleRow } from "@/components/BackButton";
import { MemoryTile } from "@/components/MemoryTile";
import { More } from "@/components/More";
import { comments, hearts, memories, notes } from "@/lib/db/schema";
import { loadCards, type MemoryCard } from "@/lib/memories";
import { maybeTranslated, mediaUrl, pageContext } from "@/lib/page";
import { SITE_TIME_ZONE } from "@/lib/dates";

export const metadata = { title: "♡" };

type Tab = "added" | "hearts" | "comments" | "hidden";

/**
 * "Mine": what this member added (memories and notes on the wall), gave a heart to, or wrote a
 * comment under, newest first. Only their own; everyone sees only their own page. "Hidden" holds
 * the memories hidden from the family that they may change (an admin: all of them), to show
 * again or delete for good.
 */
export default async function MinePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { db, viewer, lang, t } = await pageContext();
  const m = t.mine;
  const asked = (await searchParams).tab;
  const tab: Tab = asked === "hearts" || asked === "comments" || asked === "hidden" ? asked : "added";

  let cards: MemoryCard[] = [];
  let myNotes: { id: string; text: string; createdAt: Date }[] = [];
  const said = new Map<string, string>();
  const inOrder = async (ids: string[]) => {
    if (!ids.length) return [];
    const list = await loadCards(db, inArray(memories.id, ids));
    const at = new Map(ids.map((id, i) => [id, i]));
    return list.sort((a, b) => (at.get(a.id) ?? 0) - (at.get(b.id) ?? 0));
  };
  if (tab === "added") {
    [cards, myNotes] = await Promise.all([
      loadCards(db, eq(memories.authorId, viewer.id), [desc(memories.createdAt), desc(memories.id)]),
      db.select({ id: notes.id, text: notes.text, createdAt: notes.createdAt }).from(notes).where(eq(notes.memberId, viewer.id)).orderBy(desc(notes.createdAt)),
    ]);
  } else if (tab === "hidden") {
    cards = await loadCards(db, and(isNotNull(memories.hiddenAt), isAdmin(viewer) ? undefined : eq(memories.authorId, viewer.id)), [desc(memories.hiddenAt), desc(memories.id)], undefined, true);
  } else if (tab === "hearts") {
    const rows = await db.select({ id: hearts.memoryId }).from(hearts).where(eq(hearts.memberId, viewer.id)).orderBy(desc(hearts.createdAt));
    cards = await inOrder(rows.map((row) => row.id));
  } else {
    const rows = await db.select({ id: comments.memoryId, text: comments.text }).from(comments).where(eq(comments.memberId, viewer.id)).orderBy(desc(comments.createdAt));
    for (const row of rows) if (!said.has(row.id)) said.set(row.id, row.text);
    cards = await inOrder([...said.keys()]);
  }
  cards = await maybeTranslated(db, cards, lang, true);
  const dateOf = (date: Date) => new Intl.DateTimeFormat(lang, { timeZone: SITE_TIME_ZONE, day: "numeric", month: "long", year: "numeric" }).format(date);

  const tabs: { key: Tab; label: string }[] = [
    { key: "added", label: m.added },
    { key: "hearts", label: m.hearts },
    { key: "comments", label: m.comments },
    { key: "hidden", label: m.hiddenTab },
  ];
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <TitleRow title={m.title} back={{ href: "/", label: t.common.back }} />
      <p className="mt-3 max-w-2xl text-soft">{tab === "hidden" ? m.hiddenIntro : m.intro}</p>
      <nav className="mt-6 flex flex-wrap gap-2" aria-label={m.title}>
        {tabs.map((item) => (
          <Link
            key={item.key}
            href={item.key === "added" ? "/mine" : `/mine?tab=${item.key}`}
            aria-current={item.key === tab ? "page" : undefined}
            className={`rounded-full px-4 py-2 text-sm font-medium ring-1 ${item.key === tab ? "bg-ink text-paper ring-ink" : "bg-card text-soft ring-line hover:text-ink"}`}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      {tab === "comments" ? (
        // Shown in steps as the list is scrolled (components/More.tsx): someone may have added thousands.
        <More as="ul" className="mt-8 flex flex-col gap-3" blockClass="space-y-3">
          {cards.map((card) => (
            <li key={card.id}>
              <Link href={`/m/${card.id}`} className="flex items-start gap-4 rounded-[20px] bg-card p-3 ring-1 ring-line hover:ring-ink/30">
                {mediaUrl(card.thumbPath) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={mediaUrl(card.thumbPath)!} alt="" className="h-20 w-20 shrink-0 rounded-xl object-cover" />
                ) : (
                  <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-raised p-2 text-center text-xs text-soft">{card.title ?? ""}</span>
                )}
                <span className="min-w-0">
                  {(card.title || card.text) && <span dir="auto" className="line-clamp-1 block font-medium">{card.title || card.text}</span>}
                  <span className="mt-1 block text-xs text-faint">{m.you}</span>
                  <span dir="auto" className="line-clamp-3 block text-sm text-soft">{said.get(card.id)}</span>
                </span>
              </Link>
            </li>
          ))}
        </More>
      ) : tab === "hidden" ? (
        cards.length > 0 && (
          <More className="mt-8" blockClass="masonry">
            {cards.map((card) => (
              <div key={card.id}>
                <MemoryTile card={card} lang={lang} showDate />
                <HiddenItemActions memoryId={card.id} labels={{ unhide: t.memory.unhide, deleteForever: m.deleteForever, confirmDelete: t.memory.confirmDelete, error: t.common.error }} />
              </div>
            ))}
          </More>
        )
      ) : (
        cards.length > 0 && (
          <More className="mt-8" blockClass="masonry">
            {cards.map((card) => (
              <MemoryTile key={card.id} card={card} lang={lang} showDate />
            ))}
          </More>
        )
      )}

      {tab === "added" && myNotes.length > 0 && (
        <section className="mt-12">
          <h2 className="text-lg font-semibold tracking-tight">{m.notes}</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {myNotes.map((note) => (
              <li key={note.id}>
                <Link href="/wall" className="block rounded-[20px] bg-card p-4 ring-1 ring-line hover:ring-ink/30">
                  <p dir="auto" className="line-clamp-5 whitespace-pre-line">{note.text}</p>
                  <p className="mt-2 text-xs text-faint">{dateOf(note.createdAt)}</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {cards.length === 0 && !(tab === "added" && myNotes.length > 0) && <p className="mt-10 text-soft">{tab === "hidden" ? m.hiddenEmpty : m.empty}</p>}
    </div>
  );
}
