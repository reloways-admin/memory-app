import { notFound } from "next/navigation";
import { TitleRow } from "@/components/BackButton";
import { ShowVideo } from "@/components/shows/ShowVideo";
import { lifeSpan } from "@/lib/dates";
import { nameFor } from "@/lib/names";
import { pageContext } from "@/lib/page";
import { playerSlides, showOpening, withClosing } from "@/lib/player-slides";
import { ownTitle } from "@/lib/show-title";
import { getShow, showAccess } from "@/lib/slideshows";

export async function generateMetadata({ params }: PageProps<"/shows/[id]/video">) {
  const { db, viewer } = await pageContext();
  const found = await getShow(db, (await params).id);
  // A private slideshow's title is not shown to anyone who may not see it.
  return { title: found && (await showAccess(db, found.show, viewer)).see ? found.show.title : undefined };
}

/**
 * A slideshow as a video file (components/shows/ShowVideo.tsx), made in the browser from the same
 * slides the player shows: for anyone who may see the slideshow.
 */
export default async function VideoPage({ params }: PageProps<"/shows/[id]/video">) {
  const { id } = await params;
  const { db, viewer, settings, lang, t } = await pageContext();
  const found = await getShow(db, id);
  if (!found) notFound();
  const access = await showAccess(db, found.show, viewer);
  if (!access.see) notFound();
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 md:px-8">
      <header className="mb-8">
        <p className="mb-2 text-sm font-medium text-soft">{t.shows.videoPage.title}</p>
        <TitleRow title={ownTitle(found.show.title) ?? t.shows.newTitle} className="font-display text-4xl md:text-5xl" back={{ href: access.edit ? `/shows/${id}` : "/shows", label: t.common.back }} />
        <p className="mt-3 max-w-2xl text-soft">{t.shows.videoPage.intro}</p>
      </header>
      <ShowVideo
        lang={lang}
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
    </div>
  );
}
