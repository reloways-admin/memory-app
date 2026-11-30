import Link from "next/link";
import { undatedMemories } from "@/lib/memories";
import { pageContext } from "@/lib/page";
import { MemoryTile } from "@/components/MemoryTile";
import { ChevronIcon } from "@/components/Icons";

export default async function UndatedPage() {
  const { db, lang, t } = await pageContext();
  const cards = await undatedMemories(db);
  return (
    <div className="mx-auto max-w-5xl px-4 md:px-8">
      <nav className="pt-6 text-sm text-soft">
        <Link href="/" className="inline-flex items-center gap-1 hover:text-ink">
          <ChevronIcon dir="back" size={16} />
          {t.timeline.allYears}
        </Link>
      </nav>
      <header className="py-8">
        <h1 className="font-display text-4xl font-medium md:text-5xl">{t.timeline.undatedTitle}</h1>
        <p className="mt-3 max-w-prose text-soft">{t.timeline.undatedBody}</p>
      </header>
      <div className="masonry pb-16">
        {cards.map((card) => (
          <MemoryTile key={card.id} card={card} lang={lang} />
        ))}
      </div>
    </div>
  );
}
