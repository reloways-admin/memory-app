import Link from "next/link";
import { QuoteIcon } from "./Icons";

/**
 * A note written to them (the wall, lib/wall.ts), small, among what was added recently on the home
 * page: its paper and colour from the wall, its first words, who wrote it. It opens where the wall shows it.
 */
export function NoteSquare({ href, text, tone, by }: { href: string; text: string; tone: number; by: string | null }) {
  return (
    <Link
      href={href}
      aria-label={text.slice(0, 80)}
      className={`note-${tone} zoom relative flex aspect-square w-24 shrink-0 snap-start flex-col overflow-hidden rounded-[12px] p-2.5 text-start md:w-28`}
    >
      <QuoteIcon size={12} className="note-accent mb-1 shrink-0" />
      <span dir="auto" className="line-clamp-4 hyphens-auto text-[11px] leading-[1.3] text-ink/85 [overflow-wrap:anywhere]">
        {text}
      </span>
      {by && (
        <bdi className="mt-auto block truncate pt-1 text-[10px] font-medium text-soft">
          {by}
        </bdi>
      )}
    </Link>
  );
}
