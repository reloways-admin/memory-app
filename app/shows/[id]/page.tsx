import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { allPeopleAndPlaces } from "@/lib/memories";
import { getShow, slideCandidates } from "@/lib/slideshows";
import { mediaUrl, pageContext } from "@/lib/page";
import { ShowEditor } from "@/components/shows/ShowEditor";
import { ChevronIcon } from "@/components/Icons";

/** The slideshow's editor (its maker and admins); others go straight to playing it. */
export default async function ShowPage({ params }: PageProps<"/shows/[id]">) {
  const { id } = await params;
  const { db, viewer, lang, t } = await pageContext();
  const found = await getShow(db, id);
  if (!found) notFound();
  const canEdit = found.show.createdBy === viewer.id || isAdmin(viewer);
  if (!canEdit) redirect(`/shows/${id}/play`);
  const [candidates, options] = await Promise.all([slideCandidates(db), allPeopleAndPlaces(db)]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <nav className="mb-6 text-sm text-soft">
        <Link href="/shows" className="inline-flex items-center gap-1 hover:text-ink">
          <ChevronIcon dir="back" size={16} />
          {t.shows.title}
        </Link>
      </nav>
      <ShowEditor
        lang={lang}
        show={{
          id: found.show.id,
          title: found.show.title,
          seconds: found.show.seconds,
          showWords: found.show.showWords,
          showDates: found.show.showDates,
          motion: found.show.motion,
        }}
        initialSlides={found.slides.map((slide) => ({ memoryId: slide.card.id, caption: slide.caption }))}
        candidates={candidates.map((card) => ({
          id: card.id,
          kind: card.kind === "story" ? "story" : "photo",
          thumb: mediaUrl(card.thumbPath),
          title: card.title,
          text: card.text,
          date: formatDate(card, lang),
          year: card.year,
          personIds: card.people.map((person) => person.id),
        }))}
        people={options.people.map(({ id: personId, name }) => ({ id: personId, name }))}
        canDelete={canEdit}
      />
    </div>
  );
}
