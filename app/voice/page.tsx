import Link from "next/link";
import { isPublicDemo } from "@/lib/demo";
import { and, eq, sql } from "drizzle-orm";
import { memories } from "@/lib/db/schema";
import { loadCards } from "@/lib/memories";
import { maybeTranslated, mediaUrl, pageContext } from "@/lib/page";
import { formatDate } from "@/lib/dates";
import { chatLine } from "@/lib/audio";
import { nameFor } from "@/lib/names";
import { AudioPlayer } from "@/components/AudioPlayer";
import { TitleRow } from "@/components/BackButton";
import { MicIcon, PlusIcon } from "@/components/Icons";

export async function generateMetadata() {
  const { settings, lang, t } = await pageContext();
  return { title: t.voice.title(nameFor(settings, lang)) };
}

/** Newest first, as the family remembers back; recordings without a date last. */
const NEWEST_FIRST = [
  sql`${memories.year} desc nulls last`,
  sql`${memories.month} desc nulls last`,
  sql`${memories.day} desc nulls last`,
  sql`${memories.takenAt} desc nulls last`,
  sql`${memories.createdAt} desc`,
];

/**
 * Their voice: the recordings in the remembered person's own voice, by year, and in a second tab
 * the family and friends telling about them. Nothing plays by itself; one gentle line comes before
 * their own voice, and its first play starts softly. From here a recording can be added or made.
 */
export default async function VoicePage({ searchParams }: PageProps<"/voice">) {
  const { db, settings, lang, t } = await pageContext();
  const name = nameFor(settings, lang);
  const tab = (await searchParams).tab === "told" ? "told" : "own";
  const [own, told] = await Promise.all([true, false].map((mine) => db.$count(memories, and(eq(memories.kind, "audio"), eq(memories.ownVoice, mine)))));
  const cards = await maybeTranslated(db, await loadCards(db, and(eq(memories.kind, "audio"), eq(memories.ownVoice, tab === "own")), NEWEST_FIRST), lang, true);

  const groups: { year: number | null; cards: typeof cards }[] = [];
  for (const card of cards) {
    const last = groups[groups.length - 1];
    if (last && last.year === card.year) last.cards.push(card);
    else groups.push({ year: card.year, cards: [card] });
  }
  const labels = { play: t.voice.play, pause: t.voice.pause, cantPlay: t.voice.cantPlay, download: t.voice.download, seek: t.voice.seek };
  const voice = tab === "own" ? "own" : "told";

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 md:px-8">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1">
          <TitleRow title={t.voice.title(name)} className="font-display text-4xl md:text-5xl" back={{ href: "/", label: t.common.back }} />
          <p className="mt-2 max-w-md text-soft">{t.voice.intro(name)}</p>
        </div>
        {/* The public demo takes no recordings (lib/demo.ts). */}
        {!isPublicDemo() && (
        <div className="flex flex-wrap gap-2">
          <Link href={`/add?kind=audio&how=file&voice=${voice}`} className="inline-flex items-center gap-2 rounded-full bg-card px-4 py-2.5 text-[15px] font-medium ring-1 ring-line hover:ring-ink/30">
            <PlusIcon size={18} />
            {t.voice.addFile}
          </Link>
          <Link href={`/add?kind=audio&how=record&voice=${voice}`} className="btn-primary inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-[15px] font-medium">
            <MicIcon size={18} />
            {t.voice.record}
          </Link>
        </div>
        )}
      </header>

      {tab === "own" && (
        <div className="mt-7 rounded-[20px] bg-glow-soft px-5 py-4">
          <p className="font-semibold">{t.voice.gentleTitle(name)}</p>
          <p className="mt-0.5 text-sm text-soft">{t.voice.gentleBody}</p>
        </div>
      )}

      <nav aria-label={t.voice.title(name)} className="mt-7 flex flex-wrap gap-2">
        {(
          [
            ["own", t.voice.tabOwn(name), own],
            ["told", t.voice.tabTold(name), told],
          ] as const
        ).map(([key, label, n]) => (
          <Link
            key={key}
            href={key === "own" ? "/voice" : "/voice?tab=told"}
            data-nav="tab"
            aria-current={tab === key ? "page" : undefined}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium ring-1 transition ${tab === key ? "bg-ink text-paper ring-ink" : "bg-card ring-line hover:ring-ink/30"}`}
          >
            <bdi>{label}</bdi>
            <span className="tabular-nums opacity-70">{n}</span>
          </Link>
        ))}
      </nav>

      {cards.length === 0 ? (
        <p className="mt-10 max-w-md text-soft">{tab === "own" ? t.voice.emptyOwn(name) : t.voice.emptyTold(name)}</p>
      ) : (
        groups.map((group) => (
          <section key={group.year ?? "none"} className="mt-9">
            <h2 className="mb-3 text-2xl font-semibold tabular-nums tracking-tight">{group.year ?? t.voice.undated}</h2>
            <ul className="space-y-3">
              {group.cards.map((card) => {
                const src = mediaUrl(card.audioPath);
                const date = formatDate(card, lang);
                const who = card.people.map((person) => person.name).join(", ");
                return (
                  <li key={card.id} className="rounded-[20px] bg-card px-4 py-4 ring-1 ring-line sm:px-5">
                    {src && (
                      <AudioPlayer
                        src={src}
                        peaks={card.peaks}
                        duration={card.duration}
                        own={card.ownVoice}
                        soft={card.ownVoice}
                        title={card.title || card.text.slice(0, 80) || t.voiceReview.untitled}
                        labels={labels}
                      />
                    )}
                    <Link href={`/m/${card.id}`} className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 ps-[3.625rem] text-xs text-soft hover:text-ink">
                      {date && <span>{date}</span>}
                      {who && <bdi className="truncate">{who}</bdi>}
                      {card.chatApp && <bdi className="truncate">{chatLine({ app: card.chatApp, name: card.chatName, speaker: card.speaker }, t.voiceReview.sentBy)}</bdi>}
                      {tab === "told" && card.authorName && <bdi className="truncate">{t.time.by(card.authorName)}</bdi>}
                      <span className="underline underline-offset-2">{t.time.open}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
