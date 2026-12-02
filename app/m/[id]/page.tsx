import { and, eq, sql } from "drizzle-orm";
import { memories } from "@/lib/db/schema";
import Link from "next/link";
import { OpenablePhoto } from "@/components/PhotoViewer";
import { downloadName } from "@/lib/download-name";
import { AudioPlayer } from "@/components/AudioPlayer";
import { chatLine } from "@/lib/audio";
import { Transcript } from "@/components/Transcript";
import { ChatThread } from "@/components/ChatThread";
import { threadWithUrls } from "@/lib/page";
import { transcriptionAvailable } from "@/lib/ai/transcribe";
import { notFound } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { allPeopleAndPlaces, getMemory, heartNames, memoryComments, neighbours } from "@/lib/memories";
import { KnowMore } from "@/components/KnowMore";
import { mediaUrl, pageContext } from "@/lib/page";
import { parseVideoUrl } from "@/lib/video";
import { aiEnabled } from "@/lib/ai";
import { HeartButton } from "@/components/HeartButton";
import { Translatable } from "@/components/Translate";
import { Comments } from "@/components/Comments";
import { MemoryActions } from "@/components/MemoryActions";
import { nameFor } from "@/lib/names";
import { ChevronIcon, EditIcon, PlaceIcon } from "@/components/Icons";
import { BackButton } from "@/components/BackButton";
import { Avatar } from "@/components/Avatar";
import { faceUrl } from "@/lib/face";
import { googleMapsUrl } from "@/lib/maps";
import { spotLabel } from "@/lib/geo-shape";
import { keptTranslations } from "@/lib/translate-run";
import type { TextRef } from "@/lib/translate";

export async function generateMetadata({ params }: PageProps<"/m/[id]">) {
  const { db } = await pageContext();
  const card = await getMemory(db, (await params).id);
  return { title: card?.title || card?.text.slice(0, 40) || undefined };
}

export default async function MemoryPage({ params }: PageProps<"/m/[id]">) {
  const { id } = await params;
  const { db, viewer, settings, lang, t } = await pageContext();
  const card = await getMemory(db, id);
  if (!card) notFound();
  const [around, notes, hearts, inMoments] = await Promise.all([
    neighbours(db, id),
    memoryComments(db, id),
    heartNames(db, id),
    // Moments from chats this photo was sent in (lib/thread.ts: photo.memoryId).
    card.kind === "photo" || card.kind === "video"
      ? db
          .select({ id: memories.id, title: memories.title })
          .from(memories)
          .where(and(eq(memories.kind, "chat"), sql`${memories.thread} @> ${JSON.stringify([{ photo: { memoryId: id } }])}::jsonb`))
          .limit(10)
      : Promise.resolve([] as { id: string; title: string | null }[]),
  ]);
  // The words and comments in the reader's language where a translation is kept; the rest is made for next time.
  const textRefs: TextRef[] = [
    ...(card.title?.trim() ? [{ kind: "memory.title" as const, id: card.id }] : []),
    ...(card.text.trim() ? [{ kind: "memory.text" as const, id: card.id }] : []),
    ...notes.filter((note) => note.text.trim()).map((note) => ({ kind: "comment" as const, id: note.id })),
  ];
  const kept = await keptTranslations(db, textRefs, lang, viewer.id);
  const canEdit = card.authorId === viewer.id || isAdmin(viewer);
  const date = formatDate(card, lang);
  const video = card.kind === "video" ? parseVideoUrl(card.videoUrl) : null;
  const full = mediaUrl(card.fullPath);
  const aiOn = aiEnabled();
  // Whoever can't edit it may still add a missing date (or a better one than "around") or place.
  const needDate = card.precision === "none" || card.approx;
  const needPlace = !card.placeId;
  const fillPlaces = !canEdit && (needDate || needPlace) ? (await allPeopleAndPlaces(db)).places : null;

  // Back to the timeline, with this memory open over it (components/TimeCanvas.tsx).
  const back = { href: `/#m=${card.id}`, label: t.nav.timeline };

  return (
    <article className="mx-auto max-w-5xl px-4 pb-16 md:px-8">
      <nav className="flex items-center justify-between pt-6 text-sm text-soft">
        <div className="flex items-center gap-1" aria-label={t.memory.olderNewer}>
          {around.prev && (
            <Link href={`/m/${around.prev}`} aria-label={t.timeline.previous} className="rounded-full p-2 hover:bg-card hover:text-ink">
              <ChevronIcon dir="back" size={18} />
            </Link>
          )}
          {around.next && (
            <Link href={`/m/${around.next}`} aria-label={t.timeline.next} className="rounded-full p-2 hover:bg-card hover:text-ink">
              <ChevronIcon size={18} />
            </Link>
          )}
        </div>
        <BackButton href={back.href} label={back.label} />
      </nav>

      <div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div>
          {card.kind === "photo" && full && (
            <div className="print relative mx-auto w-fit" title={t.memory.openOriginal}>
              {/* A tap shows it full screen, to zoom and download; a Live Photo plays on a long press, or from LIVE. */}
              <OpenablePhoto
                src={full}
                clip={mediaUrl(card.clipPath)}
                alt={card.text.slice(0, 160)}
                liveLabel={t.memory.playLive}
                openLabel={t.memory.openOriginal}
                className="max-h-[78dvh] w-auto max-w-full object-contain"
                width={card.width ?? undefined}
                height={card.height ?? undefined}
                downloadName={downloadName(card)}
                labels={{
                  title: t.memory.viewer,
                  close: t.common.close,
                  zoomIn: t.memory.zoomIn,
                  zoomOut: t.memory.zoomOut,
                  more: t.memory.more,
                  download: t.memory.download,
                  save: t.memory.savePhoto,
                }}
              />
            </div>
          )}
          {inMoments.length > 0 && (
            <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-soft">
              <span>{t.links.inChat}:</span>
              {inMoments.map((moment) => (
                <Link key={moment.id} href={`/m/${moment.id}`} className="font-medium text-ink underline underline-offset-2">
                  <bdi>{moment.title || t.moments.readTitle}</bdi>
                </Link>
              ))}
            </p>
          )}
          {card.kind === "video" && card.videoPath && (
            // A video kept here: played from its parts (app/media), its frame shown until it starts.
            <div className="print mx-auto w-fit">
              <video
                controls
                playsInline
                preload="metadata"
                poster={full ?? undefined}
                src={mediaUrl(card.videoPath) ?? undefined}
                width={card.width ?? undefined}
                height={card.height ?? undefined}
                className="max-h-[78dvh] w-auto max-w-full bg-black"
              />
            </div>
          )}
          {video && (
            <div className="print">
              <iframe
                src={video.embedUrl}
                title={card.title ?? "video"}
                className="aspect-video w-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
          )}
          {card.kind === "audio" && card.audioPath && (
            // A recording: their own voice comes with a gentle line, and starts softly.
            <div className="rounded-[24px] bg-card p-5 ring-1 ring-line md:p-8">
              {card.ownVoice ? (
                <div className="mb-6 rounded-[16px] bg-glow-soft px-4 py-3">
                  <p className="text-sm font-semibold">{t.voice.gentleTitle(nameFor(settings, lang))}</p>
                  <p className="mt-0.5 text-sm text-soft">{t.voice.gentleBody}</p>
                </div>
              ) : (
                <p className="mb-5 text-sm font-medium text-soft">{t.voice.tabTold(nameFor(settings, lang))}</p>
              )}
              <AudioPlayer
                src={mediaUrl(card.audioPath)!}
                peaks={card.peaks}
                duration={card.duration}
                own={card.ownVoice}
                size="lg"
                soft={card.ownVoice}
                labels={{ play: t.voice.play, pause: t.voice.pause, cantPlay: t.voice.cantPlay, download: t.voice.download, seek: t.voice.seek }}
              />
              <Transcript lang={lang} target={{ kind: "memory", id: card.id }} text={card.transcript} canWrite={canEdit && transcriptionAvailable()} canEdit={canEdit} />
              {card.chatApp && (
                <p className="mt-4 text-sm text-soft">
                  <bdi>{chatLine({ app: card.chatApp, name: card.chatName, speaker: card.speaker }, t.voiceReview.sentBy)}</bdi>
                </p>
              )}
            </div>
          )}
          {card.kind === "chat" && card.thread && (
            // A moment from a chat, as it was written, with its photos and voice messages.
            <div className="rounded-[24px] bg-card p-4 ring-1 ring-line md:p-6">
              <ChatThread lang={lang} thread={threadWithUrls(card.thread) ?? []} />
              {card.chatApp && (
                <p className="mt-4 text-sm text-soft">
                  <bdi>{chatLine({ app: card.chatApp, name: card.chatName, speaker: null }, t.voiceReview.sentBy)}</bdi>
                </p>
              )}
            </div>
          )}
          {card.kind === "story" && (
            <div className="rounded-[24px] bg-card px-6 py-8 ring-1 ring-line md:px-10 md:py-12">
              <Translatable
                lang={lang}
                canTranslate={aiOn}
                kept={kept}
                parts={[
                  { kind: "memory.title", id: card.id, text: card.title ?? "", as: "h1", className: "mb-6 font-display text-3xl leading-tight md:text-4xl" },
                  { kind: "memory.text", id: card.id, text: card.text, className: "words text-lg leading-[1.8]" },
                ]}
              />
            </div>
          )}
        </div>

        <div className="space-y-7">
          {card.kind !== "story" && (
            <div>
              {card.title || card.text ? (
                <Translatable
                  lang={lang}
                  canTranslate={aiOn}
                  kept={kept}
                  parts={[
                    { kind: "memory.title", id: card.id, text: card.title ?? "", as: "h1", className: "mb-3 font-display text-3xl leading-tight" },
                    { kind: "memory.text", id: card.id, text: card.text, className: "words text-xl leading-relaxed" },
                  ]}
                />
              ) : (
                <p className="text-sm text-faint">{t.memory.noWords}</p>
              )}
            </div>
          )}

          <dl className="space-y-3 text-sm">
            {date && (
              <div>
                <dt className="sr-only">{t.edit.date}</dt>
                <dd className="font-display text-lg">{date}</dd>
              </div>
            )}
            {card.placeName && card.placeId && (
              <div>
                <dt className="sr-only">{t.memory.place}</dt>
                <dd className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Link href={`/places/${card.placeId}`} className="inline-flex items-center gap-1.5 text-soft hover:text-ink">
                    <PlaceIcon size={16} />
                    <bdi>{card.placeName}</bdi>
                  </Link>
                  <a
                    href={card.spot?.url ?? googleMapsUrl({ lat: card.lat, lng: card.lng, name: card.placeOriginal ?? card.placeName })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-faint underline-offset-2 hover:text-ink hover:underline"
                  >
                    {t.places.map}
                  </a>
                </dd>
              </div>
            )}
            {card.spot && (
              <div>
                <dt className="sr-only">{t.spot.label}</dt>
                <dd>
                  <a href={card.spot.url} target="_blank" rel="noopener noreferrer" title={t.spot.open} className="inline-flex items-start gap-1.5 text-sm text-soft underline decoration-line underline-offset-2 hover:text-ink">
                    {!(card.placeName && card.placeId) && <PlaceIcon size={16} />}
                    <bdi>{spotLabel(card.spot)}</bdi>
                    <span aria-hidden="true">↗</span>
                  </a>
                </dd>
              </div>
            )}
            {card.people.length > 0 && (
              <div>
                <dt className="mb-1.5 text-xs text-faint">{t.memory.people}</dt>
                <dd className="flex flex-wrap gap-1.5">
                  {card.people.map((person) => (
                    <Link
                      key={person.id}
                      href={`/people/${person.id}`}
                      className="rounded-full border border-line bg-card px-3 py-1 hover:border-ink"
                    >
                      {person.name}
                    </Link>
                  ))}
                </dd>
              </div>
            )}
            {card.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 text-xs text-soft">
                {card.tags.map((tag) => (
                  <span key={tag} className="rounded-full bg-line/60 px-2 py-0.5">
                    {tag}
                  </span>
                ))}
              </div>
            )}
            {card.authorName && (
              <p className="flex items-center gap-2 text-xs text-faint">
                <Avatar name={card.authorName} src={card.authorFace} size={26} />
                <span>{t.memory.by(card.authorName)}</span>
              </p>
            )}
          </dl>
          {fillPlaces && (
            <div className="mt-6">
              <KnowMore lang={lang} memoryId={card.id} needDate={needDate} needPlace={needPlace} places={fillPlaces} born={settings.born ?? null} />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <HeartButton
              memoryId={card.id}
              viewer={{ id: viewer.id, name: viewer.name }}
              hearts={hearts}
              labels={{ heart: t.memory.heart, remove: t.memory.removeHeart }}
            />
            {canEdit && (
              <Link href={`/m/${card.id}/edit`} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3.5 py-2 text-sm text-soft hover:text-ink">
                <EditIcon size={16} />
                {t.common.edit}
              </Link>
            )}
          </div>

          <MemoryActions
            memoryId={card.id}
            lang={lang}
            canEdit={canEdit}
            canSetCover={isAdmin(viewer) && card.kind === "photo"}
            isCover={settings.coverMemoryId === card.id}
            photoSrc={card.kind === "photo" ? full : null}
            isInvite={settings.invitePhotoFrom === card.id}
            canDescribe={canEdit && card.kind === "photo" && aiOn}
            aiNote={card.aiNote}
            labels={{
              delete: t.common.delete,
              confirmDelete: t.memory.confirmDelete,
              setCover: t.memory.setCover,
              isCover: t.memory.isCover,
              setInvite: t.memory.setInvite(nameFor(settings, lang)),
              isInvite: t.memory.isInvite(nameFor(settings, lang)),
              error: t.common.error,
              describe: t.memory.describe,
              describing: t.memory.describing,
              aiNote: t.memory.aiNote,
              failed: t.add.aiFailed,
              suggested: t.add.suggested,
            }}
          />

          <Comments
            memoryId={card.id}
            viewer={{ id: viewer.id, name: viewer.name, face: faceUrl(viewer) }}
            admin={isAdmin(viewer)}
            lang={lang}
            canTranslate={aiOn}
            kept={kept}
            comments={notes.map((note) => ({ ...note, createdAt: note.createdAt.toISOString() }))}
            labels={{ title: t.memory.comments, placeholder: t.memory.writeComment, send: t.memory.send, remove: t.memory.deleteComment }}
          />
        </div>
      </div>
    </article>
  );
}
