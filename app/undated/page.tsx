import { undatedMemories } from "@/lib/memories";
import { maybeTranslated, pageContext } from "@/lib/page";
import { MemoryTile } from "@/components/MemoryTile";

import { TitleRow } from "@/components/BackButton";
import Link from "next/link";

export default async function UndatedPage() {
  const { db, lang, t } = await pageContext();
  const cards = await maybeTranslated(db, await undatedMemories(db), lang, true);
  return (
    <div className="mx-auto max-w-5xl px-4 md:px-8">
      <header className="py-8">
        <TitleRow title={t.timeline.undatedTitle} className="font-display text-4xl font-medium md:text-5xl" back={{ href: "/", label: t.common.back }} />
        <p className="mt-3 max-w-prose text-soft">{t.timeline.undatedBody}</p>
        {cards.length > 0 && (
          <Link href="/undated/help" className="btn-primary mt-5 inline-block rounded-full px-6 py-3 font-medium">
            {t.know.helpButton}
          </Link>
        )}
      </header>
      <div className="masonry pb-16">
        {cards.map((card) => (
          <MemoryTile key={card.id} card={card} lang={lang} />
        ))}
      </div>
    </div>
  );
}
