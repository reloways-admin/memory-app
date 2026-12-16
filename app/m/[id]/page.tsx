import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import { faces as foundFaces, members, memories, people as allPeople } from "@/lib/db/schema";
import { localMemberName } from "@/lib/local-names";
import { photoStamps, takenOffBySite } from "@/lib/face-fix";
import { SiteTookOff } from "@/components/faces/SiteTookOff";
import Link from "next/link";
import { OpenablePhoto } from "@/components/PhotoViewer";
import { downloadName } from "@/lib/download-name";
import { AudioPlayer } from "@/components/AudioPlayer";
import { chatLine } from "@/lib/audio";
import { Transcript } from "@/components/Transcript";
import { threadWithUrls } from "@/lib/page";
import { transcriptionAvailable } from "@/lib/ai/transcribe";
import { notFound, redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { formatDate, parseDate, type Lang, SITE_TIME_ZONE } from "@/lib/dates";
import { allPeopleAndPlaces, aroundMemory, getMemory, heartNames, memoryComments, SHOWN, type AroundRow } from "@/lib/memories";
import { HiddenNote } from "@/components/HiddenControls";
import { chatFaces } from "@/lib/chat-faces";
import { senderFaces } from "@/lib/thread";
import { KnowMore } from "@/components/KnowMore";
import { mediaUrl, pageContext } from "@/lib/page";
import { parseVideoUrl } from "@/lib/video";
import { fakeAi, aiEnabled } from "@/lib/ai";
import { HeartButton } from "@/components/HeartButton";
import { type Part, TranslatedPart, TranslatedTags, TranslateLine, TranslateRow, TranslateScope } from "@/components/Translate";
import { Comments } from "@/components/Comments";
import { MemoryActions } from "@/components/MemoryActions";
import { nameFor } from "@/lib/names";
import { EditIcon, PlaceIcon } from "@/components/Icons";
import { Avatar } from "@/components/Avatar";
import { viewerFace } from "@/lib/member-face";
import { googleMapsUrl } from "@/lib/maps";
import { spotLabel } from "@/lib/geo-shape";
import { keptTranslations } from "@/lib/translate-run";
import { tagsText, threadRefs } from "@/lib/translate";
import type { TextRef } from "@/lib/translate";
import { UpClose, type UpClosePeer } from "@/components/UpClose";
import { ChatMoment, DownloadButton, Expandable, ShareButton, UpCloseVideo, WhenWasThis } from "@/components/UpCloseParts";
import { placeInDay, windowAround } from "@/lib/up-close";
import { OnlyForNote, WhoSees } from "@/components/OnlyFor";
import { inSelection, onlyCalm, seesCalm, VIEW_COOKIE, whereNow } from "@/lib/calm";
import { hiddenFor, selectionWhere, threadPhotoIds } from "@/lib/calm-access";
import { cookies } from "next/headers";
import { cache } from "react";
import { yearByShown } from "@/lib/year-by";

const LOCALE: Record<Lang, string> = { he: "he-IL", de: "de-DE", en: "en-GB" };

/** Who is looking and the place, once for the page and its title: the page and generateMetadata share it. */
const contextOnce = cache(() => pageContext({ quiet: true }));
/** The memory itself, read once for the page and its title. */
const memoryOnce = cache(async (id: string) => getMemory((await contextOnce()).db, id));

export async function generateMetadata({ params }: PageProps<"/m/[id]">) {
  const card = await memoryOnce((await params).id);
  if (card?.hiddenAt) return {};
  return { title: card?.title || card?.text.slice(0, 40) || undefined };
}

/** The day a memory beside this one leads to, short ("17 July"; with its year when that is another one). */
function shortWhen(row: Pick<AroundRow, "year" | "month" | "day" | "precision" | "approx">, lang: Lang, year: number | null = row.year): string | null {
  if (row.year === null || row.precision === "none") return null;
  if (row.precision === "day" && row.month !== null && row.day !== null && row.year === year) {
    return new Intl.DateTimeFormat(LOCALE[lang], { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(row.year, row.month - 1, row.day)));
  }
  return formatDate(row, lang);
}

/**
 * A memory "Up close" (components/UpClose.tsx): the closest distance of the timeline, with
 * everything about it. The timeline opens it in place; a link opens it straight here.
 */
export default async function MemoryPage({ params, searchParams }: PageProps<"/m/[id]">) {
  const { id } = await params;
  // Beside the timeline on a computer, in its panel (components/SidePeek.tsx): its narrow form.
  const peek = (await searchParams).peek === "1";
  const { db, viewer, settings, lang, t, calm } = await contextOnce();
  const card = await memoryOnce(id);
  if (!card) notFound();
  const canEdit = card.authorId === viewer.id || isAdmin(viewer);
  // Kept for a few people only (lib/calm.ts): they see it too.
  const keptForMe = !!card.onlyFor?.includes(viewer.id);
  // Hidden from the family: only whoever may change it sees it (to show it again or delete it).
  if (card.hiddenAt && !canEdit && !keptForMe) notFound();
  // Someone who sees only the selection opens only what it shows them (its memories, the family's
  // words, what is kept for them) and what they shared themselves.
  if (onlyCalm(calm.ready, calm.access) && !inSelection(card) && !keptForMe && card.authorId !== viewer.id) redirect("/");
  // Looking at the selection (lib/calm.ts): the arrows and the strip go only through it; someone
  // who sees nothing else gets no links out of it (people, places, chats).
  const inCalm = seesCalm(calm.ready, calm.access, (await cookies()).get(VIEW_COOKIE)?.value);
  const closed = onlyCalm(calm.ready, calm.access);
  // Inside the selection nothing leads out of it: people, places and chats are plain words, as the
  // family sees them (an admin goes to "Personal" for the links).
  const plain = closed || inCalm;
  const undated = card.precision === "none" || card.year === null;
  // Whoever can't edit it may still add a missing date (or a better one than "around") or place.
  const needDate = card.precision === "none" || card.approx;
  const needPlace = !card.placeId;
  // Whoever may change it can keep it for a few people only (components/OnlyFor.tsx).
  // Where it appears (for everyone, personal, kept for a few): not while it is simply hidden.
  const canPlace = canEdit && (!card.hiddenAt || !!card.onlyFor?.length);
  // The faces found on the photo (lib/faces.ts): who they are can be said or put right on their own page.
  // Where "Who's in the photo" stands (lib/face-fix.ts: photoStamps), and who the site took off by itself.
  const facesOfPhoto = async () => {
    const faceCount = settings.facesOn && !closed && card.fullPath ? Number((await db.select({ n: count() }).from(foundFaces).where(eq(foundFaces.memoryId, card.id)))[0]?.n ?? 0) : 0;
    const [stamp, offIds] = await Promise.all([
      faceCount > 0 && !plain ? photoStamps(db, [card.id]).then((stamps) => stamps.get(card.id) ?? null) : Promise.resolve(null),
      faceCount > 0 && !plain && canEdit ? takenOffBySite(db, card.id) : Promise.resolve([] as string[]),
    ]);
    const siteOff = offIds.length
      ? (await db.select({ id: allPeople.id, name: allPeople.name, names: allPeople.names }).from(allPeople).where(inArray(allPeople.id, offIds))).map((person) => ({ id: person.id, name: nameFor(person, lang) }))
      : [];
    return { faceCount, stamp, siteOff };
  };
  // Everything else the page shows, read at once: each read is a trip to the database, so none waits
  // for another (moving from one memory to the next waits for all of them).
  const [{ faceCount, stamp, siteOff }, around, notes, hearts, inMoments, yearBy, keptNames, pickable, myFace, fillPlaces, chatFaceMap] = await Promise.all([
    facesOfPhoto(),
    aroundMemory(db, id, 4, inCalm ? selectionWhere(viewer) : undefined),
    // Someone who sees only the selection: no one else's personal comments (lib/calm.ts).
    memoryComments(db, id, closed ? { viewerId: viewer.id } : undefined),
    heartNames(db, id),
    // Moments from chats this photo was sent in (lib/thread.ts: photo.memoryId).
    card.kind === "photo" || card.kind === "video"
      ? db
          .select({ id: memories.id, title: memories.title })
          .from(memories)
          .where(and(SHOWN, eq(memories.kind, "chat"), sql`${memories.thread} @> ${JSON.stringify([{ photo: { memoryId: id } }])}::jsonb`))
          .limit(10)
      : Promise.resolve([] as { id: string; title: string | null }[]),
    // A year someone in the family gave when asked (lib/years.ts): who it is from, while it is still their year (lib/year-by.ts).
    undated || !yearByShown(card)
      ? Promise.resolve(null)
      : db
          .select({ name: localMemberName() })
          .from(memories)
          .innerJoin(members, eq(members.id, memories.yearBy))
          .where(eq(memories.id, card.id))
          .limit(1)
          .then((rows) => rows[0]?.name ?? null),
    // Kept for a few: for whom.
    card.onlyFor?.length
      ? db
          .select({ id: members.id, name: localMemberName() })
          .from(members)
          .where(inArray(members.id, card.onlyFor))
          .then((rows) => rows.map((row) => row.name).join(", "))
      : Promise.resolve(null),
    canPlace
      ? db
          .select({ id: members.id, name: localMemberName() })
          .from(members)
          .where(isNull(members.revokedAt))
          .then((rows) => rows.filter((row) => row.id !== viewer.id))
      : Promise.resolve([] as { id: string; name: string }[]),
    viewerFace(db, viewer),
    !canEdit && (needDate || needPlace) ? allPeopleAndPlaces(db).then((all) => all.places) : Promise.resolve(null),
    // A chat moment: a photo beside each sender's messages (his own, the member's, or who brought it).
    card.kind === "chat" && card.thread ? chatFaces(db, settings) : Promise.resolve(null),
  ]);
  // The words and comments in the reader's language where a translation is kept; the rest is made for next time.
  const textRefs: TextRef[] = [
    ...(card.title?.trim() ? [{ kind: "memory.title" as const, id: card.id }] : []),
    ...(card.text.trim() ? [{ kind: "memory.text" as const, id: card.id }] : []),
    ...(card.transcript?.trim() ? [{ kind: "memory.transcript" as const, id: card.id }] : []),
    ...(card.tags.some((tag) => tag.trim()) ? [{ kind: "memory.tags" as const, id: card.id }] : []),
    ...notes.filter((note) => note.text.trim()).map((note) => ({ kind: "comment" as const, id: note.id })),
    // A chat moment's messages (made into all three languages when it was published).
    ...(card.kind === "chat" ? threadRefs(card.id, card.thread) : []),
  ];
  const kept = await keptTranslations(db, textRefs, lang, viewer.id);
  const date = formatDate(card, lang);
  const video = card.kind === "video" ? parseVideoUrl(card.videoUrl) : null;
  const full = mediaUrl(card.fullPath);
  const aiOn = aiEnabled();
  // Translating the family's words (components/Translate.tsx): with the AI, or its stand-in on a computer.
  const canTranslate = aiOn || fakeAi();
  const faces = card.kind === "chat" && card.thread && chatFaceMap ? senderFaces(card.thread, chatFaceMap, card.authorId ? { face: card.authorFace } : null) : undefined;

  // Where it stands in time: the pill, the memories on each side, the film strip, the ruler.
  const born = parseDate(settings.born).year;
  const died = parseDate(settings.died).year;
  const age = card.year !== null && born !== null && card.year >= born ? card.year - born : null;
  const rows = around?.rows ?? [];
  const at = around?.at ?? 0;
  const shownById = new Map((around?.shown ?? []).map((row) => [row.id, row]));
  const detail = (index: number) => (rows[index] ? shownById.get(rows[index].id) : undefined);
  const peer = (row: AroundRow | undefined): UpClosePeer | null =>
    row
      ? {
          id: row.id,
          kind: row.kind,
          full: row.kind === "photo" || row.kind === "video" ? mediaUrl(row.fullPath ?? row.thumbPath) : null,
          ratio: row.width && row.height ? row.width / row.height : 1,
          title: row.title,
          text: row.text,
          label: shortWhen(row, lang, card.year),
        }
      : null;
  const span = windowAround(rows.length, at, 4);
  const strip = rows
    .slice(span.start, span.end)
    .flatMap((row) => shownById.get(row.id) ?? [])
    .map((row) => ({ id: row.id, kind: row.kind, thumb: mediaUrl(row.thumbPath), title: row.title || row.text.slice(0, 60) || null }));
  const inDay = placeInDay(rows, at);
  const dayLabel = shortWhen(card, lang);
  const position = undated
    ? rows.length > 1
      ? t.upClose.position(at + 1, rows.length)
      : null
    : inDay
      ? `${t.upClose.position(inDay.n, inDay.of)} · ${dayLabel}`
      : null;
  const month = card.month !== null && card.year !== null ? new Intl.DateTimeFormat(LOCALE[lang], { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(card.year, card.month - 1, 1))) : null;
  const crumbs: { label: string; level: 0 | 1 | 2 | 3 }[] = [{ label: t.time.levels[0], level: 0 }];
  // The last step says only what the steps before it don't: "1979 › July › 16 July · age 41".
  const ageLabel = age !== null ? t.timeline.age(age) : null;
  let here = [date, ageLabel].filter(Boolean).join(" · ");
  if (undated) {
    crumbs.push({ label: t.time.undated, level: 3 });
    here = rows.length > 1 ? t.upClose.position(at + 1, rows.length) : t.time.undated;
  } else {
    if (card.precision === "month" || card.precision === "day") crumbs.push({ label: String(card.year), level: 1 });
    if (card.precision === "day" && month) crumbs.push({ label: month, level: 2 });
    if (card.precision === "day" && dayLabel) here = [dayLabel, ageLabel].filter(Boolean).join(" · ");
    if (card.precision === "month" && month) here = [month, ageLabel].filter(Boolean).join(" · ");
    if (yearBy) here = [here, t.years.yearBy(yearBy)].filter(Boolean).join(" · ");
  }
  const first = around?.years.first ?? null;
  const last = around?.years.last ?? null;
  const ruler = first !== null && last !== null ? { from: Math.min(born ?? first, first), to: Math.max(died ?? last, last), year: undated ? null : card.year } : null;

  const visual = (card.kind === "photo" && !!full) || (card.kind === "video" && (!!card.videoPath || !!video));
  const shown = { viewTransitionName: "open-media" } as const;
  const viewerLabels = {
    title: t.memory.viewer,
    close: t.common.close,
    zoomIn: t.memory.zoomIn,
    zoomOut: t.memory.zoomOut,
    more: t.memory.more,
    download: t.memory.download,
    save: t.memory.savePhoto,
    shareLink: t.upClose.shareLink,
    copied: t.upClose.copied,
  };

  const media = (
    <>
      {card.kind === "photo" && full && (
        // A tap shows it full screen, to zoom, download or share; a Live Photo plays on a long press, or from LIVE.
        <OpenablePhoto
          src={full}
          clip={mediaUrl(card.clipPath)}
          alt={card.text.slice(0, 160)}
          liveLabel={t.memory.playLive}
          openLabel={t.memory.openOriginal}
          className="max-h-full max-w-full object-contain"
          style={{ ...shown, aspectRatio: card.width && card.height ? String(card.width / card.height) : undefined }}
          openClassName="flex h-full w-full items-center justify-center"
          badgeClassName="end-3 top-3"
          width={card.width ?? undefined}
          height={card.height ?? undefined}
          downloadName={downloadName(card)}
          labels={viewerLabels}
          playOnce
        />
      )}
      {card.kind === "video" && card.videoPath && (
        // A video kept here: played from its parts (app/media), its frame shown until it starts; a swipe on it moves through time.
        <UpCloseVideo
          poster={full ?? undefined}
          src={mediaUrl(card.videoPath) ?? ""}
          width={card.width ?? undefined}
          height={card.height ?? undefined}
          style={shown}
          className="max-h-full max-w-full bg-black"
        />
      )}
      {video && (
        <iframe
          src={video.embedUrl}
          title={card.title ?? "video"}
          className="aspect-video w-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      )}
      {card.kind === "audio" && card.audioPath && (
        // A recording: their own voice comes with a gentle line, and starts softly.
        <div style={shown} className="rounded-[24px] bg-card p-5 ring-1 ring-line md:p-8">
          {card.ownVoice ? (
            <div className="mb-6 rounded-[16px] bg-glow-soft px-4 py-3">
              <p className="text-sm font-semibold">{t.voice.gentleTitle(nameFor(settings, lang))}</p>
              <p className="mt-0.5 text-sm text-soft">{t.voice.gentleBody}</p>
            </div>
          ) : (
            <p className="mb-5 text-sm font-medium text-soft">{t.voice.tabTold(nameFor(settings, lang))}</p>
          )}
          <div data-noswipe>
            <AudioPlayer
              src={mediaUrl(card.audioPath)!}
              peaks={card.peaks}
              duration={card.duration}
              own={card.ownVoice}
              size="lg"
              soft={card.ownVoice}
              labels={{ play: t.voice.play, pause: t.voice.pause, cantPlay: t.voice.cantPlay, download: t.voice.download, seek: t.voice.seek }}
            />
          </div>
          <Transcript lang={lang} target={{ kind: "memory", id: card.id }} text={card.transcript} canWrite={canEdit && transcriptionAvailable()} canEdit={canEdit} kept={kept} canTranslate={canTranslate} />
          {card.chatApp && (
            <p className="mt-4 text-sm text-soft">
              <bdi>{chatLine({ app: card.chatApp, name: card.chatName, speaker: card.speaker }, t.voiceReview.sentBy)}</bdi>
            </p>
          )}
        </div>
      )}
      {card.kind === "chat" && card.thread && (
        // A moment from a chat, as it was written: its first messages, and all of them a tap away.
        <div style={shown} className="rounded-[24px] bg-card p-4 ring-1 ring-line md:p-6">
          <ChatMoment key={lang} lang={lang} thread={threadWithUrls(card.thread, await hiddenFor(db, viewer, threadPhotoIds([card.thread]))) ?? []} faces={faces} memoryId={card.id} kept={kept} canTranslate={canTranslate} />
          {card.chatApp && (
            <p className="mt-4 text-sm text-soft">
              <bdi>{chatLine({ app: card.chatApp, name: card.chatName, speaker: null }, t.voiceReview.sentBy)}</bdi>
            </p>
          )}
        </div>
      )}
      {card.kind === "story" && (
        // A story (a letter) on the notes' paper, with the site's warm quote mark: its title, who wrote
        // it and when, then its words (all at once when opened from its first lines, lib/side-peek.ts).
        <div style={shown} className="story-paper rounded-[24px] px-6 py-8 md:px-10 md:py-12">
          <span aria-hidden="true" className="note-mark">
            ”
          </span>
          <TranslateScope
            lang={lang}
            canTranslate={canTranslate}
            kept={kept}
            parts={[
              { kind: "memory.title", id: card.id, text: card.title ?? "", as: "h1", className: "mt-3 text-[28px] font-semibold leading-tight tracking-tight md:text-[34px]" },
              { kind: "memory.text", id: card.id, text: card.text, className: "words text-lg leading-[1.8]" },
            ]}
          >
            <TranslatedPart kind="memory.title" id={card.id} />
            {card.authorName && (
              <p className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-soft">
                <Avatar name={card.authorName} src={card.authorFace} size={30} />
                <bdi className="font-semibold text-ink/85">{card.authorName}</bdi>
                <span>· {t.common.writtenOn(new Intl.DateTimeFormat({ he: "he-IL", de: "de-DE", en: "en-GB" }[lang], { timeZone: SITE_TIME_ZONE, day: "numeric", month: "long", year: "numeric" }).format(card.createdAt))}</span>
              </p>
            )}
            <div className="mb-7 mt-5 border-t border-[var(--note-edge)]" />
            <Expandable key={card.id} lang={lang} id={card.id} paper>
              <TranslatedPart kind="memory.text" id={card.id} />
            </Expandable>
            <TranslateLine className="mt-4" />
          </TranslateScope>
        </div>
      )}
    </>
  );

  // Kept for a few: for whom (and, for whoever may change it, "show it to everyone"); else hidden as before.
  const hiddenNote = keptNames ? (
    <OnlyForNote memoryId={card.id} note={keptForMe && !canEdit ? t.calm.onlyYou : t.calm.onlyForNote(keptNames)} canEdit={canEdit} labels={{ showEveryone: t.calm.showEveryone, error: t.common.error }} />
  ) : card.hiddenAt ? (
    <HiddenNote memoryId={card.id} labels={{ hidden: t.memory.hidden, note: t.memory.hiddenNote, unhide: t.memory.unhide, error: t.common.error }} />
  ) : null;
  // The memory's own words in the reader's language where a translation is kept (components/Translate.tsx):
  // the title and its words on top, the keywords in the list, and one "Language" line to see them as written.
  const ownWords: Part[] = [
    ...(card.kind !== "story"
      ? [
          { kind: "memory.title" as const, id: card.id, text: card.title ?? "", as: "h1" as const, className: "text-[22px] font-semibold leading-snug tracking-tight" },
          { kind: "memory.text" as const, id: card.id, text: card.text, className: "words mt-3 text-xl leading-relaxed" },
        ]
      : []),
    { kind: "memory.tags" as const, id: card.id, text: tagsText(card.tags) },
  ];
  const when = [date, ageLabel].filter(Boolean).join(" · ");
  // The details list: a label beside each line (in a grid, so the labels line up).
  const row = "contents";
  const label = "max-w-28 text-xs text-faint";
  const details = (
    <TranslateScope lang={lang} canTranslate={canTranslate} kept={kept} parts={ownWords}>
      {/* On a computer, beside the photo, at the top of its words (on a phone it is above the photo). */}
      {hiddenNote && visual && <div className="hidden lg:block">{hiddenNote}</div>}
      {/* On top, only what and when: the title, its date with the age, then the words written with it. */}
      {card.kind !== "story" && (
        <div>
          {card.title?.trim() ? (
            <>
              <TranslatedPart kind="memory.title" id={card.id} />
              {when && <p className="mt-1 font-display text-lg">{when}</p>}
            </>
          ) : (
            // No title: the date is the heading.
            <h1 className="text-[22px] font-semibold leading-snug tracking-tight">{when || t.time.undated}</h1>
          )}
          <TranslatedPart kind="memory.text" id={card.id} />
        </div>
      )}
      {card.kind === "story" && when && <p className="font-display text-lg">{when}</p>}

      {canEdit && undated && <WhenWasThis lang={lang} memoryId={card.id} />}

      <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-3 text-sm">
        {((card.placeName && card.placeId) || card.spot) && (
          <div className={row}>
            <dt className={label}>{t.memory.place}</dt>
            <dd className="space-y-1">
              {card.placeName && card.placeId && (
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {plain ? (
                    <span className="inline-flex items-center gap-1.5 text-soft">
                      <PlaceIcon size={16} />
                      <bdi>{card.placeName}</bdi>
                    </span>
                  ) : (
                    <Link href={`/places/${card.placeId}`} className="inline-flex items-center gap-1.5 text-soft hover:text-ink">
                      <PlaceIcon size={16} />
                      <bdi>{card.placeName}</bdi>
                    </Link>
                  )}
                  <a
                    href={card.spot?.url ?? googleMapsUrl({ lat: card.lat, lng: card.lng, name: card.placeOriginal ?? card.placeName })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-faint underline-offset-2 hover:text-ink hover:underline"
                  >
                    {t.places.map}
                  </a>
                </span>
              )}
              {card.spot && (
                <a href={card.spot.url} target="_blank" rel="noopener noreferrer" title={t.spot.open} className="flex items-start gap-1.5 text-sm text-soft underline decoration-line underline-offset-2 hover:text-ink">
                  {!(card.placeName && card.placeId) && <PlaceIcon size={16} />}
                  <bdi>{spotLabel(card.spot)}</bdi>
                  <span aria-hidden="true">↗</span>
                </a>
              )}
            </dd>
          </div>
        )}
        {(card.people.length > 0 || faceCount > 0) && (
          <div className={row}>
            <dt className={label}>{card.kind === "photo" ? t.memory.peoplePhoto : t.memory.people}</dt>
            <dd>
              <span className="flex flex-wrap items-center gap-1.5">
                {card.people.map((person) =>
                  plain ? (
                    <span key={person.id} className="rounded-full border border-line bg-card px-3 py-1">
                      {person.name}
                    </span>
                  ) : (
                    <Link key={person.id} href={`/people/${person.id}`} className="rounded-full border border-line bg-card px-3 py-1 hover:border-ink">
                      {person.name}
                    </Link>
                  ),
                )}
                {faceCount > 0 && (
                  <Link href={`/m/${card.id}/faces`} className="px-1.5 py-1 text-sm text-soft underline decoration-line underline-offset-2 hover:text-ink">
                    {t.faces.fixLink}
                  </Link>
                )}
                {/* Where "Who's in the photo" stands (lib/face-fix.ts). */}
                {stamp && (
                  <Link
                    href={`/m/${card.id}/faces`}
                    title={t.faces.stampHelp[stamp]}
                    className={stamp === "look" ? "rounded-full bg-glow-soft px-2 py-0.5 text-xs font-medium text-ink" : "text-xs text-faint hover:text-ink"}
                  >
                    {t.faces.stamp[stamp]}
                  </Link>
                )}
              </span>
              {siteOff.length > 0 && <SiteTookOff lang={lang} memoryId={card.id} people={siteOff} />}
            </dd>
          </div>
        )}
        {card.tags.some((tag) => tag.trim()) && (
          <div className={row}>
            <dt className={label}>{t.edit.tags}</dt>
            <dd>
              <TranslatedTags id={card.id} tags={card.tags} className="flex flex-wrap gap-1.5 text-xs text-soft" chipClassName="rounded-full bg-line/60 px-2 py-0.5" />
            </dd>
          </div>
        )}
        {card.authorName && (
          <div className={row}>
            <dt className={label}>{t.memory.addedBy}</dt>
            <dd className="flex items-center gap-2 text-soft">
              <Avatar name={card.authorName} src={card.authorFace} size={22} />
              <span>{card.authorName}</span>
            </dd>
          </div>
        )}
        {/* "Translated from German · Show original": for the title, the words and the keywords together. */}
        <TranslateRow label={t.memory.language} className={row} labelClassName={label} />
      </dl>
      {inMoments.length > 0 && !plain && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-soft">
          <span>{t.links.inChat}:</span>
          {inMoments.map((moment) => (
            <Link key={moment.id} href={`/m/${moment.id}`} className="font-medium text-ink underline underline-offset-2">
              <bdi>{moment.title || t.moments.readTitle}</bdi>
            </Link>
          ))}
        </p>
      )}
      {fillPlaces && <KnowMore lang={lang} memoryId={card.id} needDate={needDate} needPlace={needPlace} places={fillPlaces} born={settings.born ?? null} />}

      {/* One row of buttons; what is used now and then waits in "⋯ More" (components/MemoryActions.tsx). */}
      <div className="flex flex-wrap items-center gap-2">
        <HeartButton memoryId={card.id} viewer={{ id: viewer.id, name: viewer.name }} hearts={hearts} labels={{ heart: t.memory.heart, remove: t.memory.removeHeart }} />
        {canEdit && (
          <Link href={`/m/${card.id}/edit`} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3.5 py-2 text-sm text-soft hover:text-ink">
            <EditIcon size={16} />
            {t.common.edit}
          </Link>
        )}
        <ShareButton lang={lang} title={card.title ?? undefined} />
        {/* The photo (its high-quality copy when one was kept), a Live Photo's video, or a kept video, as files (components/UpCloseParts.tsx). */}
        <DownloadButton
          lang={lang}
          photo={card.kind === "photo" && full ? { src: mediaUrl(card.bestPath) ?? full, name: downloadName(card) } : null}
          clip={card.kind === "photo" && card.clipPath ? { src: mediaUrl(card.clipPath)!, name: downloadName({ ...card, fullPath: card.clipPath }) } : null}
          video={card.kind === "video" && card.videoPath ? { src: mediaUrl(card.videoPath)!, name: downloadName({ ...card, fullPath: card.videoPath }) } : null}
        />
        <MemoryActions
          memoryId={card.id}
          lang={lang}
          canEdit={canEdit}
          canSetCover={isAdmin(viewer) && card.kind === "photo"}
          isCover={settings.coverMemoryId === card.id}
          photoSrc={card.kind === "photo" ? full : null}
          isInvite={settings.invitePhotoFrom === card.id}
          canDescribe={canEdit && card.kind === "photo" && aiOn}
          hidden={!!card.hiddenAt}
          labels={{
            more: t.memory.more,
            hide: t.memory.hide,
            delete: t.common.delete,
            confirmDelete: t.memory.confirmDelete,
            setCover: t.memory.setCover,
            isCover: t.memory.isCover,
            setInvite: t.memory.setInvite(nameFor(settings, lang)),
            isInvite: t.memory.isInvite(nameFor(settings, lang)),
            error: t.common.error,
            describe: t.memory.describe,
            describing: t.memory.describing,
            failed: t.add.aiFailed,
            suggested: t.add.suggested,
          }}
        />
      </div>

      {canPlace && (settings.calmOn || pickable.length > 0) && (
        <WhoSees
          memoryId={card.id}
          lang={lang}
          people={pickable}
          now={whereNow(card)}
          selection={settings.calmOn}
          admin={isAdmin(viewer)}
          writing={card.kind === "story"}
        />
      )}

      {/* What the AI saw in the photo: for admins only, closed (it never reaches anyone else's page). */}
      {isAdmin(viewer) && card.aiNote && (
        <details className="rounded-xl border border-dashed border-line bg-card/60 px-4 py-3 text-sm">
          <summary className="cursor-pointer text-xs text-soft">
            {t.memory.aiNote}
            <span className="ms-2 rounded-full bg-glow-soft px-2 py-0.5 text-[11px] font-medium text-ink">{t.memory.adminOnly}</span>
          </summary>
          <p className="mt-2 text-soft" lang="en" dir="ltr">
            {card.aiNote}
          </p>
        </details>
      )}

      <Comments
        memoryId={card.id}
        viewer={{ id: viewer.id, name: viewer.name, face: myFace }}
        admin={isAdmin(viewer)}
        lang={lang}
        choice={settings.calmOn}
        where={whereNow(card)}
        canTranslate={canTranslate}
        kept={kept}
        comments={notes.map((note) => ({ ...note, createdAt: note.createdAt.toISOString(), editedAt: note.editedAt ? note.editedAt.toISOString() : null }))}
        labels={{ title: t.memory.comments, placeholder: t.memory.writeComment, send: t.memory.send, remove: t.memory.deleteComment }}
      />
    </TranslateScope>
  );

  return (
    <UpClose
      id={card.id}
      rtl={lang === "he"}
      visual={visual}
      crumbs={crumbs}
      here={here || t.time.undated}
      prev={peer(detail(at - 1))}
      next={peer(detail(at + 1))}
      strip={strip}
      at={strip.findIndex((thumb) => thumb.id === card.id)}
      position={visual ? position : null}
      ruler={ruler}
      levels={[...t.time.levels, t.upClose.level]}
      labels={{
        earlier: t.time.prev,
        later: t.time.next,
        zoomOut: t.upClose.toTimeline,
        zoomIn: t.time.zoomIn,
        film: t.upClose.film,
        toTimeline: t.upClose.toTimeline,
        rail: t.time.rail,
        details: t.upClose.details,
        fullSize: t.memory.openOriginal,
      }}
      media={media}
      details={details}
      notice={hiddenNote}
      zoomable={card.kind === "photo" && !!full}
      peek={peek}
    />
  );
}
