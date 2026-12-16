import { QuoteIcon } from "./Icons";
import { OpenWritten } from "./OpenWritten";

const SQUARE = "zoom relative flex aspect-square w-24 shrink-0 snap-start flex-col overflow-hidden rounded-[12px] p-2.5 text-start md:w-28";

/**
 * A note written to them (the wall, lib/wall.ts), small, among what was added recently on the home
 * page: its paper and colour from the wall, its first words, who wrote it. It opens as on the
 * timeline (components/OpenWritten.tsx): beside it on a computer, its own page on a phone.
 */
export function NoteSquare({ id, text, tone, by }: { /** Its id on the timeline ("note-" and the note's own, lib/time.ts: noteItems). */ id: string; text: string; tone: number; by: string | null }) {
  return (
    <OpenWritten id={id} spot={`recent-${id}`} label={text.slice(0, 80)} className={`note-${tone} ${SQUARE}`}>
      <QuoteIcon size={12} className="note-accent mb-1 shrink-0" />
      <span dir="auto" className="line-clamp-4 hyphens-auto text-[11px] leading-[1.3] text-ink/85 [overflow-wrap:anywhere]">
        {text}
      </span>
      {by && <bdi className="mt-auto block truncate pt-1 text-[10px] font-medium text-soft">{by}</bdi>}
    </OpenWritten>
  );
}

/** A story (a letter), the same size beside the notes: on the same paper, its title (or first words), who wrote it. */
export function StorySquare({ id, title, text, by }: { id: string; title: string | null; text: string; by: string | null }) {
  const head = title?.trim();
  return (
    <OpenWritten id={id} spot={`recent-${id}`} label={(head || text).slice(0, 80)} className={`story-paper ${SQUARE}`}>
      <QuoteIcon size={12} className="note-accent mb-1 shrink-0" />
      <span
        dir="auto"
        className={`hyphens-auto [overflow-wrap:anywhere] ${head ? "line-clamp-3 text-[13px] font-semibold leading-[1.25] text-ink md:text-[14px]" : "line-clamp-4 text-[11px] leading-[1.3] text-ink/85"}`}
      >
        {head || text}
      </span>
      {by && <bdi className="mt-auto block truncate pt-1 text-[10px] font-medium text-soft">{by}</bdi>}
    </OpenWritten>
  );
}
