import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { formatDate, monthName } from "@/lib/dates";
import { getMemory, heartNames, memoryComments, neighbours } from "@/lib/memories";
import { mediaUrl, pageContext } from "@/lib/page";
import { parseVideoUrl } from "@/lib/video";
import { aiEnabled } from "@/lib/ai";
import { HeartButton } from "@/components/HeartButton";
import { Translatable } from "@/components/Translate";
import { Comments } from "@/components/Comments";
import { MemoryActions } from "@/components/MemoryActions";
import { ChevronIcon, EditIcon, PlaceIcon } from "@/components/Icons";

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
  const [around, notes, hearts] = await Promise.all([neighbours(db, id), memoryComments(db, id), heartNames(db, id)]);
  const canEdit = card.authorId === viewer.id || isAdmin(viewer);
  const date = formatDate(card, lang);
  const video = card.kind === "video" ? parseVideoUrl(card.videoUrl) : null;
  const full = mediaUrl(card.fullPath);
  const aiOn = aiEnabled();

  const back =
    card.year === null
      ? { href: "/undated", label: t.home.undated }
      : card.month === null
        ? { href: `/year/${card.year}`, label: String(card.year) }
        : { href: `/year/${card.year}/${card.month}`, label: `${monthName(card.month, lang)} ${card.year}` };

  return (
    <article className="mx-auto max-w-5xl px-4 pb-16 md:px-8">
      <nav className="flex items-center justify-between pt-6 text-sm text-soft">
        <Link href={back.href} className="inline-flex items-center gap-1 hover:text-ink">
          <ChevronIcon dir="back" size={16} />
          {back.label}
        </Link>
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
      </nav>

      <div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div>
          {card.kind === "photo" && full && (
            <a href={full} target="_blank" rel="noopener" title={t.memory.openOriginal} className="block">
              <div className="print mx-auto w-fit">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={full}
                  alt={card.text.slice(0, 160)}
                  className="max-h-[78dvh] w-auto max-w-full object-contain"
                  width={card.width ?? undefined}
                  height={card.height ?? undefined}
                />
              </div>
            </a>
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
          {card.kind === "story" && (
            <div className="rounded-[24px] bg-card px-6 py-8 ring-1 ring-line md:px-10 md:py-12">
              <Translatable
                lang={lang}
                canTranslate={aiOn}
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
                <dd>
                  <Link href={`/places/${card.placeId}`} className="inline-flex items-center gap-1.5 text-soft hover:text-ink">
                    <PlaceIcon size={16} />
                    {card.placeName}
                  </Link>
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
            {card.authorName && <p className="text-xs text-faint">{t.memory.by(card.authorName)}</p>}
          </dl>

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
            canDescribe={canEdit && card.kind === "photo" && aiOn}
            aiNote={card.aiNote}
            labels={{
              delete: t.common.delete,
              confirmDelete: t.memory.confirmDelete,
              setCover: t.memory.setCover,
              isCover: t.memory.isCover,
              describe: t.memory.describe,
              describing: t.memory.describing,
              aiNote: t.memory.aiNote,
              failed: t.add.aiFailed,
              suggested: t.add.suggested,
            }}
          />

          <Comments
            memoryId={card.id}
            viewerId={viewer.id}
            admin={isAdmin(viewer)}
            lang={lang}
            canTranslate={aiOn}
            comments={notes.map((note) => ({ ...note, createdAt: note.createdAt.toISOString() }))}
            labels={{ title: t.memory.comments, placeholder: t.memory.writeComment, send: t.memory.send, remove: t.memory.deleteComment }}
          />
        </div>
      </div>
    </article>
  );
}
