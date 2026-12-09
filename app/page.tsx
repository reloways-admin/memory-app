import Link from "next/link";
import { Suspense } from "react";
import type { Viewer } from "@/lib/auth";
import type { Db } from "@/lib/db/client";
import type { Lang } from "@/lib/dates";
import type { Messages } from "@/lib/i18n/messages";
import type { TimeItem } from "@/lib/time-item";
import { TimelineWaiting } from "@/components/TimelineWaiting";
import { lifeSpan, parseDate } from "@/lib/dates";
import { getMemory, onThisDay, recentMemories, totalCount } from "@/lib/memories";
import { maybeTranslated, mediaUrl, pageContext } from "@/lib/page";
import { MemoryTile } from "@/components/MemoryTile";
import { MyRelation } from "@/components/MyRelation";
import { myCard } from "@/lib/my-card";
import { nameFor } from "@/lib/names";
import { PlusIcon, QuoteIcon, VoiceIcon } from "@/components/Icons";
import { FirstSteps } from "@/components/FirstSteps";
import { TimeCanvas } from "@/components/TimeCanvas";
import { chatFaces } from "@/lib/chat-faces";
import { isAdmin } from "@/lib/auth";
import { isDemo } from "@/lib/demo";
import { eventNamesLater, noteItems, savedZoom, timeItems } from "@/lib/time";
import { listNotes } from "@/lib/wall";
import { keptTranslations } from "@/lib/translate-run";
import { NoteSquare } from "@/components/NoteSquare";
import { packTimeline, splitTimeline } from "@/lib/time-item";
import { findEvents, keptTitle } from "@/lib/events";
import { parseVideoUrl } from "@/lib/video";
import { cookies } from "next/headers";
import { seesCalm, VIEW_COOKIE } from "@/lib/calm";
import { AreaSwitch } from "@/components/AreaSwitch";
import { CalmHome } from "@/components/CalmHome";
import { YearAskCard } from "@/components/years/YearAskCard";

/**
 * The home page: who this place is for, the first-visit cards, what happened on this day in other
 * years, what was added lately, and then the timeline: the whole life on one canvas you zoom
 * (components/TimeCanvas.tsx), instead of a year, then a month, then a memory.
 */
export default async function Home({ searchParams }: PageProps<"/">) {
  const params = await searchParams;
  const welcome = params.welcome === "1";
  const { db, viewer, settings, lang, t, calm } = await pageContext({ quiet: true });
  // The quiet selection first, when the place turned it on and something is chosen (lib/calm.ts).
  if (seesCalm(calm.ready, calm.access, (await cookies()).get(VIEW_COOKIE)?.value)) {
    return <CalmHome db={db} settings={settings} lang={lang} t={t} viewer={viewer} canLeave={calm.access !== "family"} preview={calm.preview} />;
  }
  // The timeline (all the memories) comes in its own part below (HomeTimeline): everything above it
  // shows first, without waiting for it.
  const [zoom, total, today, recent, cover, faces, notes] = await Promise.all([
    savedZoom(),
    totalCount(db),
    onThisDay(db).then((cards) => maybeTranslated(db, cards, lang, true)),
    recentMemories(db, 8).then((cards) => maybeTranslated(db, cards, lang, true)),
    // A hidden memory is no one's cover.
    settings.coverMemoryId ? getMemory(db, settings.coverMemoryId).then((card) => (card?.hiddenAt ? null : card)) : Promise.resolve(null),
    chatFaces(db, settings),
    listNotes(db, 300),
  ]);
  // The notes written to them (the wall): each on the timeline on its day, and the newest among what was
  // added lately; each opens on the wall (lib/time.ts: noteItems).
  const keptNotes = await keptTranslations(db, notes.map((note) => ({ kind: "note" as const, id: note.id })), lang, viewer.id);
  const written = noteItems(notes, lang, keptNotes, (id) => `/wall#note-${id}`);
  const latest = [
    ...recent.map((card) => ({ at: card.createdAt.getTime(), card, note: null })),
    ...written.slice(0, 8).map((note) => ({ at: Date.parse(note.takenAt ?? "") || 0, card: null, note })),
  ]
    .sort((a, b) => b.at - a.at)
    .slice(0, 8);
  // The first visit asks how I knew them, once (lib/my-card.ts).
  const card = await myCard(db, viewer.id, viewer.name);
  const span = lifeSpan(settings.born, settings.died);
  const coverSrc = cover?.kind === "photo" ? mediaUrl(cover.fullPath) : null;
  const firstPhoto = recent.find((card) => card.kind === "photo");
  // The admins' First steps list carries the "add the first photos" step itself.
  const steps = isAdmin(viewer) && !settings.onboardingDismissed;

  // Over the cover photo the name is smaller, so it stays below the face; without a photo it is large.
  const intro = (onPhoto: boolean) => (
    <>
      <h1 className={`font-display leading-[0.95] ${onPhoto ? "text-4xl md:text-5xl" : "text-6xl md:text-8xl"}`}>{nameFor(settings, lang)}</h1>
      {settings.fullName && <p className="mt-3 text-lg font-medium opacity-80">{settings.fullName}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium tabular-nums opacity-75">
        {span && <span dir="ltr">{span}</span>}
        {span && total > 0 && <span aria-hidden="true">·</span>}
        {total > 0 && <span>{t.count.memories(total)}</span>}
      </div>
    </>
  );

  // Whoever may see both areas (lib/calm.ts) switches here: the selection, or the personal area.
  const canSwitch = calm.ready && calm.access !== "family";
  return (
    <div className="mx-auto max-w-6xl md:px-8">
      {canSwitch && (
        <div className="pb-4 md:pb-0">
          <AreaSwitch now="all" labels={{ label: t.calm.areaLabel, calm: t.calm.areaCalm, all: t.calm.areaAll }} />
        </div>
      )}
      {coverSrc && cover ? (
        <section className="relative overflow-hidden md:mt-6 md:rounded-[28px]">
          <Link href={`/m/${cover.id}`} className="block">
            {/* Held at the top: in a portrait the face is near the top, and a wide screen shows only a band of it. */}
            {/* 2px wider and taller on every side, inside the frame: a photo's own edge (a thin dark row
                left by cropping or editing) stays outside it, never a line along the frame. On a computer
                the frame grows with the window, from 560 to 680px tall, leaving room under it. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={coverSrc}
              alt={cover.text.slice(0, 120)}
              className="-m-[2px] h-[calc(62dvh_+_4px)] min-h-[calc(20rem_+_4px)] w-[calc(100%_+_4px)] max-w-none object-cover object-top md:h-[calc(clamp(560px,_100dvh_-_16rem,_680px)_+_4px)]"
            />
            <span className="scrim absolute inset-0" />
          </Link>
          <div className="rise pointer-events-none absolute inset-x-0 bottom-0 p-6 text-white md:p-10">{intro(true)}</div>
        </section>
      ) : (
        <section className="rise px-4 pb-6 pt-12 md:px-0 md:pt-20">{intro(false)}</section>
      )}

      <div className="px-4 md:px-0">
        {settings.about && <p dir="auto" className="words mt-8 max-w-2xl text-lg text-ink/80 md:text-xl">{settings.about}</p>}

        {/* Asked which year photos of printed photos are from (lib/years.ts): the question waits here. */}
        <YearAskCard db={db} viewerId={viewer.id} lang={lang} />

        {!card.asked && <MyRelation lang={lang} who={nameFor(settings, lang)} card={card} variant="welcome" />}

        <FirstSteps
          db={db}
          settings={settings}
          viewer={viewer}
          t={t}
          total={total}
          coverHref={firstPhoto ? `/m/${firstPhoto.id}` : null}
          welcome={welcome}
          name={nameFor(settings, lang)}
        />

        {total === 0 && !steps && (
          <section className="mt-10 rounded-[24px] bg-card p-8 text-center ring-1 ring-line md:p-12">
            <h2 className="text-2xl font-semibold tracking-tight">{t.home.emptyTitle}</h2>
            <p className="mx-auto mt-3 max-w-md text-soft">{t.home.emptyBody}</p>
            <Link href="/add" className="btn-primary mt-7 inline-flex items-center gap-2 rounded-full px-6 py-3 font-medium">
              <PlusIcon size={18} strokeWidth={2.2} />
              {t.home.addFirst}
            </Link>
          </section>
        )}

        {today.length > 0 && (
          <section className="mt-12">
            <h2 className="mb-5 flex items-center gap-2 text-xl font-semibold tracking-tight">
              <span className="h-2 w-2 rounded-full bg-glow shadow-[0_0_12px_var(--glow)]" />
              {t.home.onThisDay}
            </h2>
            <div className="masonry">
              {today.map((card) => (
                <MemoryTile key={card.id} card={card} lang={lang} showDate />
              ))}
            </div>
          </section>
        )}

        {latest.length > 0 && (total > 4 || written.length > 0) && (
          <section className="mt-12">
            <h2 className="mb-4 text-xl font-semibold tracking-tight">{t.home.recent}</h2>
            {/* Each opens Up close (app/m/[id], components/UpClose.tsx). */}
            <div className="-mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:scroll-px-0 md:px-0">
              {latest.map(({ card, note }) => {
                if (note) return <NoteSquare key={note.id} href={note.href!} text={note.text} tone={note.tone ?? 0} by={note.author?.name ?? null} />;
                if (!card) return null;
                const src =
                  card.kind === "photo" || card.videoPath ? mediaUrl(card.thumbPath) : card.kind === "video" ? (parseVideoUrl(card.videoUrl)?.thumbUrl ?? null) : null;
                // Its words: a title, its text, a conversation's first message, what is said in a recording;
                // a voice message with none of these says whose voice it is (it showed an empty card before).
                const voice = card.kind === "audio";
                const words =
                  card.title?.trim() ||
                  card.text.trim() ||
                  (card.kind === "chat" ? card.thread?.find((message) => message.text?.trim())?.text?.trim() : "") ||
                  card.transcript?.trim() ||
                  (voice ? (card.ownVoice ? t.voice.tag(nameFor(settings, lang)) : card.speaker ? t.voiceReview.fromWho(card.speaker) : t.voiceReview.untitled) : "");
                const length = voice && card.duration ? `${Math.floor(Math.round(card.duration) / 60)}:${String(Math.round(card.duration) % 60).padStart(2, "0")}` : null;
                return (
                  <Link
                    key={card.id}
                    href={`/m/${card.id}`}
                    aria-label={words.slice(0, 80)}
                    className="zoom relative block aspect-square w-24 shrink-0 snap-start overflow-hidden rounded-[12px] bg-print md:w-28"
                  >
                    {src ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      <span className="flex h-full w-full flex-col bg-glow-soft p-2.5 text-start ring-1 ring-inset ring-glow/30">
                        {voice ? <VoiceIcon size={15} className="mb-1 text-glow" /> : <QuoteIcon size={12} className="mb-1 text-glow" />}
                        {/* A long word (Immobilienmanagement) breaks with a hyphen instead of being cut at the edge. */}
                        <span dir="auto" className={`hyphens-auto text-[11px] leading-[1.3] text-ink/85 [overflow-wrap:anywhere] ${length ? "line-clamp-3" : "line-clamp-4"}`}>
                          {words}
                        </span>
                        {length && (
                          <span className="mt-auto text-[10px] tabular-nums text-soft" dir="ltr">
                            {length}
                          </span>
                        )}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </div>

      <Suspense fallback={<TimelineWaiting title={t.nav.timeline} note={t.time.loading} />}>
        <HomeTimeline
          db={db}
          lang={lang}
          t={t}
          viewer={viewer}
          settings={settings}
          zoom={zoom}
          faces={faces}
          written={written}
          simulate={isDemo() && params.sim === "1"}
        />
      </Suspense>
    </div>
  );
}

/**
 * The timeline of the home page: all the memories, read on their own, so the page above them is
 * already shown while they come (the slowest part of the page: thousands of memories).
 */
async function HomeTimeline({
  db,
  lang,
  t,
  viewer,
  settings,
  zoom,
  faces,
  written,
  simulate,
}: {
  db: Db;
  lang: Lang;
  t: Messages;
  viewer: Viewer;
  settings: Parameters<typeof nameFor>[0] & { born: string | null; died: string | null };
  zoom: Awaited<ReturnType<typeof savedZoom>>;
  faces: Awaited<ReturnType<typeof chatFaces>>;
  written: TimeItem[];
  simulate: boolean;
}) {
  const { items, titles } = await timeItems(db, lang, undefined, viewer);
  // Days that belong together and have no name yet get one from the AI, after the page has gone out.
  eventNamesLater(items, titles, viewer.id);
  const unnamedDays = findEvents(items, titles).filter((event) => !keptTitle(event, titles)).length;
  // The earliest years come with the page; the rest right after it (lib/time-item.ts splitTimeline).
  const { first, rest } = splitTimeline([...items, ...written]);
  return (
    <>
      {/* Asking the family: groups of days nobody has named yet (/help/days). */}
      {unnamedDays > 0 && (
        <div className="mx-4 mt-10 flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-glow-soft px-5 py-4 md:mx-0">
          <p className="text-[15px]">{t.connect.homeLine(unnamedDays)}</p>
          <Link href="/help/days" className="btn-primary rounded-full px-5 py-2 text-sm font-medium">
            {t.connect.homeCta}
          </Link>
        </div>
      )}
      <TimeCanvas
        lang={lang}
        name={nameFor(settings, lang)}
        born={parseDate(settings.born).year}
        died={parseDate(settings.died).year}
        items={packTimeline(first)}
        later={rest.length ? Promise.resolve(packTimeline(rest)) : undefined}
        titles={titles}
        initialLevel={zoom}
        viewer={{ id: viewer.id, name: viewer.name }}
        demo={isDemo()}
        simulate={simulate}
        faces={faces}
      />
    </>
  );
}
