import Link from "next/link";
import { formatDate, type Lang } from "@/lib/dates";
import type { MemoryCard } from "@/lib/memories";
import { mediaUrl } from "@/lib/page";
import { parseVideoUrl } from "@/lib/video";
import { CommentIcon, PlayIcon, QuoteIcon } from "./Icons";

/** One memory in a grid: a photo with its few words, a video's still, or a story's first lines. */
export function MemoryTile({
  card,
  lang,
  showDate = false,
}: {
  card: MemoryCard;
  lang: Lang;
  showDate?: boolean;
}) {
  const date = showDate ? formatDate(card, lang) : null;
  const meta = <MemoryMeta card={card} date={date} />;

  if (card.kind === "story") {
    return (
      <Link
        href={`/m/${card.id}`}
        className="group block rounded-[var(--radius)] bg-card p-5 ring-1 ring-line transition-shadow hover:shadow-[var(--shadow-lift)]"
      >
        <QuoteIcon size={20} className="mb-3 text-glow" />
        {card.title && <h3 dir="auto" className="mb-1.5 text-lg font-semibold leading-snug tracking-tight">{card.title}</h3>}
        <p dir="auto" className="words line-clamp-6 text-[15px] text-ink/80">{card.text}</p>
        {meta}
      </Link>
    );
  }

  const video = card.kind === "video" ? parseVideoUrl(card.videoUrl) : null;
  const src = card.kind === "photo" || card.videoPath ? mediaUrl(card.thumbPath) : (video?.thumbUrl ?? null);
  const ratio = card.width && card.height ? `${card.width} / ${card.height}` : card.kind === "video" ? "16 / 9" : "4 / 3";
  return (
    <Link href={`/m/${card.id}`} className="zoom group block">
      <div className="print relative">
        {src ? (
          // Our own thumbnails (or the video's still): plain img, no optimizer needed.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={card.text.slice(0, 120)} loading="lazy" className="w-full object-cover" style={{ aspectRatio: ratio }} />
        ) : (
          <div className="flex w-full items-center justify-center bg-ink text-paper" style={{ aspectRatio: ratio }}>
            <PlayIcon size={32} />
          </div>
        )}
        {card.kind === "video" && src && (
          <span className="absolute inset-0 m-auto flex h-12 w-12 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md">
            <PlayIcon size={20} />
          </span>
        )}
      </div>
      {(card.title || card.text) && (
        <p dir="auto" className="words mt-2.5 line-clamp-3 text-[14.5px] leading-snug text-ink/90">
          {card.title ? (
            <span className="font-semibold">
              {card.title}
              {card.text ? " · " : ""}
            </span>
          ) : null}
          {card.text}
        </p>
      )}
      {meta}
    </Link>
  );
}

/** A quiet line under a memory: when, who, where. No counts: this is not a feed. */
function MemoryMeta({ card, date }: { card: MemoryCard; date: string | null }) {
  const names = card.people.map((person) => person.name).join(", ");
  if (!date && !names && !card.placeName && card.comments === 0) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-faint">
      {date && <span className="text-soft">{date}</span>}
      {names && <bdi className="truncate">{names}</bdi>}
      {card.placeName && <bdi className="truncate">{card.placeName}</bdi>}
      {card.comments > 0 && <CommentIcon size={13} />}
    </div>
  );
}

/**
 * A big tile for a year or a month: its first photo, the label set on it in large type, and
 * the next few photos as small circles. Without a photo, a quiet tile with the label alone.
 */
export function CoverTile({
  href,
  thumbs,
  title,
  lines,
  tall = false,
}: {
  href: string;
  thumbs: string[];
  title: string;
  lines: string[];
  tall?: boolean;
}) {
  const cover = thumbs[0];
  const sub = lines.filter(Boolean).join(" · ");
  return (
    <Link
      href={href}
      className={`zoom group relative block overflow-hidden rounded-[var(--radius)] bg-raised ${tall ? "aspect-[4/5]" : "aspect-square"}`}
    >
      {cover && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/media/${cover}`} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
      )}
      {cover && <span className="scrim absolute inset-0" />}
      {thumbs.length > 1 && (
        <span className="absolute end-3 top-3 flex -space-x-2 rtl:space-x-reverse">
          {thumbs.slice(1, 4).map((thumb) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={thumb} src={`/media/${thumb}`} alt="" loading="lazy" className="h-7 w-7 rounded-full object-cover ring-2 ring-white/70" />
          ))}
        </span>
      )}
      <span className={`absolute inset-x-0 bottom-0 p-4 ${cover ? "text-white" : "text-ink"}`}>
        <span className="font-display block text-3xl leading-none tabular-nums md:text-4xl">{title}</span>
        {sub && <span className={`mt-1.5 block text-xs font-medium ${cover ? "text-white/80" : "text-soft"}`}>{sub}</span>}
      </span>
    </Link>
  );
}
