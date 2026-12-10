import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { formatDate } from "@/lib/dates";
import { allPeopleAndPlaces } from "@/lib/memories";
import { getShow, showAccess, showPeople, slideCandidates } from "@/lib/slideshows";
import { listMembers } from "@/lib/members";
import { mediaUrl, pageContext } from "@/lib/page";
import { ShowEditor } from "@/components/shows/ShowEditor";
import { aiEnabled } from "@/lib/ai";
import { ChevronIcon } from "@/components/Icons";

/**
 * The slideshow's editor, for whoever may change it (lib/slideshows.ts, showAccess); others who
 * may see it go straight to playing it, and for everyone else it does not exist. Its maker also
 * decides here who sees it.
 */
export default async function ShowPage({ params }: PageProps<"/shows/[id]">) {
  const { id } = await params;
  const { db, viewer, lang, t, settings } = await pageContext();
  const found = await getShow(db, id);
  if (!found) notFound();
  const access = await showAccess(db, found.show, viewer);
  if (!access.see) notFound();
  if (!access.edit) redirect(`/shows/${id}/play`);
  const [candidates, options, chosen, everyone] = await Promise.all([
    slideCandidates(db),
    allPeopleAndPlaces(db),
    showPeople(db, id),
    access.owner ? listMembers(db) : Promise.resolve([]),
  ]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-8">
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
          movement: found.show.movement,
          endCard: found.show.endCard,
          opening: found.show.opening,
          openingPhoto: found.show.openingPhoto,
          first: found.show.firstId,
          last: found.show.lastId,
        }}
        coverId={settings.coverMemoryId}
        initialSlides={found.slides.map((slide) => ({ memoryId: slide.card.id, caption: slide.caption }))}
        candidates={candidates.map((card) => ({
          id: card.id,
          kind: card.kind === "story" ? "story" : "photo",
          // A Live photo or a kept video: it can move for a few seconds (lib/show-movement.ts).
          moves: card.kind === "photo" && card.clipPath ? "live" : card.kind === "video" && card.videoPath ? "video" : null,
          thumb: mediaUrl(card.thumbPath),
          title: card.title,
          text: card.text,
          date: formatDate(card, lang),
          year: card.year,
          when:
            card.year === null
              ? null
              : [String(card.year).padStart(4, "0"), String(card.month ?? 0).padStart(2, "0"), String(card.day ?? 0).padStart(2, "0"), card.takenAt?.toISOString() ?? ""].join("-"),
          personIds: card.people.map((person) => person.id),
        }))}
        people={options.people.map(({ id: personId, name }) => ({ id: personId, name }))}
        canDelete={access.owner}
        aiOn={aiEnabled()}
        access={
          access.owner
            ? {
                visibility: found.show.visibility as "private" | "chosen" | "all",
                chosen,
                members: everyone.filter((member) => member.id !== viewer.id),
              }
            : null
        }
      />
    </div>
  );
}
