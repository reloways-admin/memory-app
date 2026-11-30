import { notFound } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { formatDate, lifeSpan } from "@/lib/dates";
import { getShow } from "@/lib/slideshows";
import { mediaUrl, pageContext } from "@/lib/page";
import { nameFor } from "@/lib/names";
import { ShowPlayer } from "@/components/shows/ShowPlayer";

export async function generateMetadata({ params }: PageProps<"/shows/[id]/play">) {
  const { db } = await pageContext();
  const found = await getShow(db, (await params).id);
  return { title: found?.show.title };
}

/** A slideshow, full screen, over everything else. */
export default async function PlayPage({ params }: PageProps<"/shows/[id]/play">) {
  const { id } = await params;
  const { db, viewer, settings, lang } = await pageContext();
  const found = await getShow(db, id);
  if (!found) notFound();
  const canEdit = found.show.createdBy === viewer.id || isAdmin(viewer);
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
      slides={found.slides.map(({ card, caption }) => ({
        id: card.id,
        kind: card.kind === "story" ? "story" : "photo",
        src: mediaUrl(card.fullPath),
        title: card.title,
        words: caption ?? [card.kind === "photo" ? card.title : null, card.text].filter(Boolean).join(" · "),
        date: formatDate(card, lang),
        people: card.people.map((person) => person.name).join(", "),
      }))}
    />
  );
}
