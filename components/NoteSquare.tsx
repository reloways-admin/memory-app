import { Avatar } from "./Avatar";
import { QuoteIcon } from "./Icons";
import { OpenWritten } from "./OpenWritten";

/** Beside the photos on the full home page: as small and square as they are. */
const SQUARE = "zoom relative flex aspect-square w-24 shrink-0 snap-start flex-col overflow-hidden rounded-[12px] p-2.5 text-start md:w-28";
/**
 * Where only words are in the row (the selection's home page): a little larger, all the same height, so more
 * of them is read. On a phone side by side in a row to swipe; from a tablet up they fill a grid (its width).
 */
const CARD = "zoom relative flex h-[184px] w-[160px] shrink-0 snap-start flex-col overflow-hidden rounded-[14px] p-3.5 text-start md:h-[196px] md:w-auto";

type Writer = { by: string | null; face?: string | null };

/** Who wrote it, at the bottom: their round photo (or first letter) and their name. */
function WrittenBy({ by, face, big }: Writer & { big: boolean }) {
  if (!by) return null;
  return (
    <span className={`mt-auto flex min-w-0 items-center ${big ? "gap-2 pt-2" : "gap-1 pt-1"}`}>
      <Avatar name={by} src={face ?? null} size={big ? 22 : 14} />
      <bdi className={`truncate font-medium text-soft ${big ? "text-[12px]" : "text-[10px]"}`}>{by}</bdi>
    </span>
  );
}

/**
 * A note written to them (the wall, lib/wall.ts), among what was added recently on the home page: its
 * paper and colour from the wall, its first words, who wrote it. `big` where only words are in the row.
 * It opens as on the timeline (components/OpenWritten.tsx): beside it on a computer, its own page on a phone.
 */
export function NoteSquare({
  id,
  text,
  tone,
  by,
  face,
  big = false,
}: Writer & { /** Its id on the timeline ("note-" and the note's own, lib/time.ts: noteItems). */ id: string; text: string; tone: number; big?: boolean }) {
  return (
    <OpenWritten id={id} spot={`recent-${id}`} label={text.slice(0, 80)} className={`note-${tone} ${big ? CARD : SQUARE}`}>
      <QuoteIcon size={big ? 14 : 12} className={`note-accent shrink-0 ${big ? "mb-1.5" : "mb-1"}`} />
      <span
        dir="auto"
        className={`hyphens-auto text-ink/85 [overflow-wrap:anywhere] ${big ? "line-clamp-5 text-[13px] leading-[1.45] md:line-clamp-6" : "line-clamp-4 text-[11px] leading-[1.3]"}`}
      >
        {text}
      </span>
      <WrittenBy by={by} face={face} big={big} />
    </OpenWritten>
  );
}

/**
 * A story (a letter) beside the notes, on the same paper: its title (or first words), then, where there
 * is room, how it begins, and who wrote it.
 */
export function StorySquare({ id, title, text, by, face, big = false }: Writer & { id: string; title: string | null; text: string; big?: boolean }) {
  const head = title?.trim();
  return (
    <OpenWritten id={id} spot={`recent-${id}`} label={(head || text).slice(0, 80)} className={`story-paper ${big ? CARD : SQUARE}`}>
      <QuoteIcon size={big ? 14 : 12} className={`note-accent shrink-0 ${big ? "mb-1.5" : "mb-1"}`} />
      {head && (
        <span
          dir="auto"
          className={`hyphens-auto font-semibold text-ink [overflow-wrap:anywhere] ${big ? "line-clamp-2 text-[15px] leading-[1.25]" : "line-clamp-3 text-[13px] leading-[1.25] md:text-[14px]"}`}
        >
          {head}
        </span>
      )}
      {(!head || big) && (
        <span
          dir="auto"
          className={`hyphens-auto text-ink/80 [overflow-wrap:anywhere] ${big ? `${head ? "mt-1 line-clamp-3 md:line-clamp-4" : "line-clamp-5 md:line-clamp-6"} text-[12.5px] leading-[1.45]` : "line-clamp-4 text-[11px] leading-[1.3]"}`}
        >
          {text}
        </span>
      )}
      <WrittenBy by={by} face={face} big={big} />
    </OpenWritten>
  );
}
