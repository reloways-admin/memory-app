import Link from "next/link";
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { aiEnabled } from "@/lib/ai";
import { isAdmin, type Viewer } from "@/lib/auth";
import type { Db } from "@/lib/db/client";
import { members, memories } from "@/lib/db/schema";
import { formatDate, lifeSpan, type Lang } from "@/lib/dates";
import { findEvents, keptTitle } from "@/lib/events";
import { faceUrl } from "@/lib/face";
import type { Messages } from "@/lib/i18n/messages";
import { getMemory, loadCards, type MemoryCard } from "@/lib/memories";
import { nameFor } from "@/lib/names";
import { maybeTranslated, mediaUrl } from "@/lib/page";
import { timeItems } from "@/lib/time";
import { keptTranslations } from "@/lib/translate-run";
import { listNotes, noteTone } from "@/lib/wall";
import { AreaSwitch } from "./AreaSwitch";
import { Avatar } from "./Avatar";
import { CalmLeave, CalmList, type CalmItem, type CalmYear } from "./CalmList";
import { Translatable } from "./Translate";
import { WallComposer } from "./WallComposer";

type Settings = Parameters<typeof nameFor>[0] & { born: string | null; died: string | null; fullName: string | null; about: string | null; coverMemoryId: string | null };

const LOCALE = { he: "he-IL", de: "de-DE", en: "en-GB" } as const;

/** In time: the year, then the month and day, then the camera's clock; undated last. */
function inTime(a: MemoryCard, b: MemoryCard): number {
  const key = (card: MemoryCard) => [card.year ?? 99999, card.month ?? 0, card.day ?? 0, card.takenAt?.getTime() ?? 0];
  const [x, y] = [key(a), key(b)];
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/**
 * What the selection shows this viewer (lib/calm.ts: inSelection): the memories chosen for it,
 * everything the family wrote that nobody kept personal, and what was kept for this viewer only
 * ("only for"; an admin sees all of those).
 */
async function calmCards(db: Db, lang: Lang, viewer: Viewer): Promise<MemoryCard[]> {
  const keptForMe = isAdmin(viewer) ? isNotNull(memories.onlyFor) : sql`${viewer.id} = any(${memories.onlyFor})`;
  const [chosen, written, kept] = await Promise.all([
    loadCards(db, eq(memories.calm, "in")),
    loadCards(db, and(eq(memories.kind, "story"), isNull(memories.calm))),
    loadCards(db, keptForMe, undefined, undefined, true),
  ]);
  const byId = new Map([...chosen, ...written, ...kept].map((card) => [card.id, card]));
  return maybeTranslated(db, [...byId.values()].sort(inTime), lang, true);
}

/**
 * The home page in the quiet selection (lib/calm.ts): the portrait, the name and the years, the
 * words about him, then year by year the chosen memories and everything the family wrote, under
 * their events' names; then what people wrote to him, with a place to write. No counts, nothing to
 * work through. All the memories at the end only for whoever may see them.
 */
export async function CalmHome({
  db,
  settings,
  lang,
  t,
  viewer,
  canLeave,
  preview = false,
}: {
  db: Db;
  settings: Settings;
  lang: Lang;
  t: Messages;
  viewer: Viewer;
  canLeave: boolean;
  /** An admin looking before it is on: only they see it (lib/calm-access.ts). */
  preview?: boolean;
}) {
  const name = nameFor(settings, lang);
  const [cards, { items, titles }, cover, notes, memberNames] = await Promise.all([
    calmCards(db, lang, viewer),
    timeItems(db, lang),
    settings.coverMemoryId ? getMemory(db, settings.coverMemoryId).then((card) => (card?.hiddenAt ? null : card)) : Promise.resolve(null),
    listNotes(db, 300, { viewerId: viewer.id }),
    db.select({ id: members.id, name: members.name }).from(members),
  ]);
  const kept = await keptTranslations(
    db,
    notes.map((note) => ({ kind: "note" as const, id: note.id })),
    lang,
    viewer.id,
  );
  const nameOf = new Map(memberNames.map((row) => [row.id, row.name]));
  const when = new Intl.DateTimeFormat(LOCALE[lang], { day: "numeric", month: "long", year: "numeric" });

  // Each memory's event, by name, where its days have one.
  const eventOf = new Map<string, string>();
  for (const event of findEvents(items, titles)) {
    const keptName = keptTitle(event, titles)?.title;
    const label = keptName ? keptName.names[lang] || keptName.title : null;
    if (label) for (const id of event.ids) eventOf.set(id, label);
  }
  const words = (card: MemoryCard) =>
    card.title?.trim() ||
    card.text.trim() ||
    (card.kind === "chat" ? (card.thread?.find((message) => message.text?.trim())?.text?.trim() ?? "") : "") ||
    card.transcript?.trim() ||
    (card.kind === "audio" ? (card.ownVoice ? t.voice.tag(name) : card.speaker ? t.voiceReview.fromWho(card.speaker) : t.voiceReview.untitled) : "");
  const item = (card: MemoryCard): CalmItem => ({
    id: card.id,
    kind: card.kind,
    thumb: card.kind === "photo" || card.videoPath ? mediaUrl(card.thumbPath) : null,
    full: card.kind === "photo" || card.videoPath ? (mediaUrl(card.fullPath) ?? mediaUrl(card.thumbPath)) : null,
    // A story: its title over its words.
    title: card.kind === "story" ? (card.title?.trim() ?? null) : null,
    words: card.kind === "story" ? card.text.trim() || (card.title?.trim() ?? "") : words(card),
    author: card.kind === "story" ? card.authorName : null,
    date: formatDate(card, lang),
    ratio: card.width && card.height ? card.width / card.height : 1,
    audio: card.kind === "audio" && card.audioPath ? { src: mediaUrl(card.audioPath)!, peaks: card.peaks, duration: card.duration, own: card.ownVoice } : null,
    // Kept for a few: "only for you", or, for an admin, whom it is for.
    only: card.onlyFor?.length
      ? card.onlyFor.includes(viewer.id) && !isAdmin(viewer)
        ? t.calm.onlyYou
        : t.calm.onlyFor(card.onlyFor.map((id) => nameOf.get(id) ?? "?").join(", "))
      : null,
  });
  // By year, oldest first: a life told in order; within a year, its events by name, then the rest.
  const years: CalmYear[] = [];
  for (const card of cards) {
    const label = card.year ? String(card.year) : "·";
    let year = years.find((entry) => entry.label === label);
    if (!year) {
      year = { year: card.year, label, groups: [] };
      years.push(year);
    }
    const event = eventOf.get(card.id) ?? null;
    let group = year.groups.find((entry) => entry.name === event);
    if (!group) {
      group = { name: event, items: [] };
      year.groups.push(group);
    }
    group.items.push(item(card));
  }
  years.sort((a, b) => (a.year ?? 99999) - (b.year ?? 99999));
  for (const year of years) year.groups.sort((a, b) => (a.name === null ? 1 : 0) - (b.name === null ? 1 : 0));

  const span = lifeSpan(settings.born, settings.died);
  const coverSrc = cover?.kind === "photo" ? mediaUrl(cover.fullPath) : null;
  const intro = (onPhoto: boolean) => (
    <>
      <h1 className={`font-display leading-[0.95] ${onPhoto ? "text-4xl md:text-5xl" : "text-6xl md:text-8xl"}`}>{name}</h1>
      {settings.fullName && <p className="mt-3 text-lg font-medium opacity-80">{settings.fullName}</p>}
      {span && (
        <p className="mt-4 text-sm font-medium tabular-nums opacity-75" dir="ltr">
          {span}
        </p>
      )}
    </>
  );

  return (
    <div className="mx-auto max-w-5xl pb-16 md:px-8">
      {/* Before it is on, only an admin sees this: said plainly, with the way back to choosing. */}
      {preview && (
        <div role="status" className="mx-4 mt-4 flex flex-wrap items-center gap-3 rounded-[18px] bg-glow-soft px-4 py-3 ring-1 ring-glow/30 md:mx-0">
          <p className="min-w-0 flex-1 basis-64 text-sm font-medium">{t.calm.previewNote}</p>
          <Link href="/calm" className="shrink-0 rounded-full bg-ink px-4 py-2 text-sm font-medium text-paper">
            {t.calm.previewBack}
          </Link>
        </div>
      )}
      {/* Whoever may see both areas switches here: the selection, or the personal area. */}
      {canLeave ? (
        <div className="pb-4 md:pb-5">
          <AreaSwitch now="calm" labels={{ label: t.calm.areaLabel, calm: t.calm.areaCalm, all: t.calm.areaAll }} />
        </div>
      ) : (
        <div className="md:h-6" />
      )}
      {coverSrc && cover ? (
        <section className="relative overflow-hidden md:rounded-[28px]">
          {/* The portrait opens its page only for whoever may open it: one who sees only the selection, only when it is in it. */}
          {canLeave || cover.calm === "in" ? (
            <Link href={`/m/${cover.id}`} className="block">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={coverSrc} alt={cover.text.slice(0, 120)} className="h-[62dvh] min-h-80 w-full object-cover object-top md:h-[560px]" />
              <span className="scrim absolute inset-0" />
            </Link>
          ) : (
            <div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={coverSrc} alt={cover.text.slice(0, 120)} className="h-[62dvh] min-h-80 w-full object-cover object-top md:h-[560px]" />
              <span className="scrim absolute inset-0" />
            </div>
          )}
          <div className="rise pointer-events-none absolute inset-x-0 bottom-0 p-6 text-white md:p-10">{intro(true)}</div>
        </section>
      ) : (
        <section className="rise px-4 pb-6 pt-12 md:px-0 md:pt-20">{intro(false)}</section>
      )}
      <div className="px-4 md:px-0">
        {settings.about && (
          <p dir="auto" className="words mt-10 max-w-2xl text-lg leading-relaxed text-ink/80 md:text-xl">
            {settings.about}
          </p>
        )}
        <CalmList
          years={years}
          labels={{
            close: t.common.close,
            previous: t.links.previous,
            next: t.links.next,
            audio: { play: t.voice.play, pause: t.voice.pause, cantPlay: t.voice.cantPlay, download: t.voice.download, seek: t.voice.seek },
          }}
        />

        {/* What people wrote to him (the wall), and a place for anyone to write: a memory written for him. */}
        <section className="mt-20" aria-labelledby="calm-written">
          <h2 id="calm-written" className="font-display text-3xl tracking-tight md:text-4xl">
            {t.calm.written(name)}
          </h2>
          <p className="mt-2 max-w-xl text-soft">{t.calm.writtenHelp(name)}</p>
          <div className="mt-6">
            <WallComposer lang={lang} me={{ name: viewer.name, face: faceUrl(viewer) }} choice />
          </div>
          {notes.length > 0 && (
            <div className="masonry mt-8">
              {notes.map((note) => (
                <article key={note.id} className={`note-${noteTone(note.id)} rounded-[var(--radius)] p-5`}>
                  <Translatable lang={lang} canTranslate={aiEnabled()} kept={kept} parts={[{ kind: "note", id: note.id, text: note.text, className: "words text-[17px] leading-relaxed" }]} />
                  <footer className="mt-4 flex items-center gap-2.5 text-xs text-soft">
                    <Avatar name={note.memberName} src={note.memberFace} size={28} />
                    <span className="min-w-0 flex-1">
                      <bdi className="block truncate font-medium text-ink/80">{note.memberName ?? "—"}</bdi>
                      <span className="block">{when.format(note.createdAt)}</span>
                    </span>
                    {/* The writer's own personal note: here only for them; everyone else who may see it, in the personal area. */}
                    {note.personal && <span className="shrink-0 rounded-full bg-paper/70 px-2 py-0.5 text-[11px] font-semibold text-soft ring-1 ring-line">{t.calm.personalTag}</span>}
                  </footer>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* All the memories, quietly at the end, only for whoever may see them (lib/calm.ts). */}
        {canLeave && <CalmLeave label={t.calm.all} hint={t.calm.allHint} />}
      </div>
    </div>
  );
}
