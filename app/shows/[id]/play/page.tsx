import { notFound } from "next/navigation";
import { lifeSpan } from "@/lib/dates";
import { playerSlides, showOpening, withClosing } from "@/lib/player-slides";
import { getShow, showAccess } from "@/lib/slideshows";
import { pageContext } from "@/lib/page";
import { nameFor } from "@/lib/names";
import { ShowPlayer } from "@/components/shows/ShowPlayer";

export async function generateMetadata({ params }: PageProps<"/shows/[id]/play">) {
  const { db, viewer } = await pageContext();
  const found = await getShow(db, (await params).id);
  // A private slideshow's title is not shown to anyone who may not see it.
  return { title: found && (await showAccess(db, found.show, viewer)).see ? found.show.title : undefined };
}

/** A slideshow, full screen, over everything else. */
export default async function PlayPage({ params }: PageProps<"/shows/[id]/play">) {
  const { id } = await params;
  const { db, viewer, settings, lang } = await pageContext();
  const found = await getShow(db, id);
  if (!found) notFound();
  const access = await showAccess(db, found.show, viewer);
  if (!access.see) notFound();
  const canEdit = access.edit;
  return (
    <ShowPlayer
      lang={lang}
      backHref={canEdit ? `/shows/${id}` : "/shows"}
      title={found.show.title}
      name={nameFor(settings, lang)}
      span={lifeSpan(settings.born, settings.died)}
      seconds={found.show.seconds}
      showWords={found.show.showWords}
      showDates={found.show.showDates}
      motion={found.show.motion}
      endCard={found.show.endCard}
      slides={withClosing(playerSlides(found.slides, lang, found.show.movement), found.show)}
      opening={await showOpening(db, found.show, settings.coverMemoryId)}
    />
  );
}
