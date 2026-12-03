import { notFound } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { getPlace, placeMemories } from "@/lib/memories";
import { maybeTranslated, pageContext } from "@/lib/page";
import { MemoryTile } from "@/components/MemoryTile";
import { More } from "@/components/More";
import { Translatable } from "@/components/Translate";
import { PlaceIcon } from "@/components/Icons";
import { aiEnabled } from "@/lib/ai";
import { googleMapsUrl } from "@/lib/maps";
import { nameFor } from "@/lib/names";
import { placeRefs } from "@/lib/translate";
import { keptTranslations } from "@/lib/translate-run";

import { EntityEditor } from "@/components/EntityEditor";
import { MakeShowButton } from "@/components/shows/MakeShowButton";
import { TitleRow } from "@/components/BackButton";

export default async function PlacePage({ params }: PageProps<"/places/[id]">) {
  const { id } = await params;
  const { db, viewer, lang, t } = await pageContext();
  const place = await getPlace(db, id);
  if (!place) notFound();
  const cards = await maybeTranslated(db, await placeMemories(db, id), lang, true);
  // A point on the map: the place's own, or the first photo here with a camera location.
  const located = cards.find((card) => card.lat !== null && card.lng !== null);
  const lat = place.lat ?? located?.lat ?? null;
  const lng = place.lng ?? located?.lng ?? null;
  const mapUrl = googleMapsUrl({ lat, lng, name: place.name });
  const name = nameFor(place, lang);
  const kept = await keptTranslations(db, placeRefs(place.id), lang, viewer.id);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <header className="mb-10">
        <TitleRow title={name} className="font-display text-5xl font-medium" back={{ href: "/places", label: t.common.back }} />
        {name !== place.name && (
          <p className="mt-1 text-sm text-faint">
            <bdi>{place.name}</bdi>
          </p>
        )}
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-faint">
          <span>{t.count.memories(cards.length)}</span>
          <a
            href={mapUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full bg-card px-3.5 py-1.5 font-medium text-ink ring-1 ring-line hover:ring-ink/40"
          >
            <PlaceIcon size={15} />
            {t.places.map}
          </a>
        </p>
        <Translatable
          lang={lang}
          canTranslate={aiEnabled()}
          kept={kept}
          parts={[{ kind: "place.about", id: place.id, text: place.about ?? "", className: "words mt-5 max-w-prose text-lg leading-relaxed" }]}
        />
        <div className="mt-6 flex flex-wrap items-start gap-2">
          <EntityEditor kind="place" lang={lang} canDelete={isAdmin(viewer)} value={{ id: place.id, name: place.name, names: place.names, about: place.about }} />
          {cards.length > 0 && (
            <MakeShowButton
              label={t.shows.fromHere}
              title={name}
              memoryIds={cards.filter((card) => card.kind !== "video").map((card) => card.id)}
            />
          )}
        </div>
      </header>
      {/* Shown in steps as the page is scrolled (components/More.tsx): a home town can hold thousands. */}
      <More blockClass="masonry">
        {cards.map((card) => (
          <MemoryTile key={card.id} card={card} lang={lang} showDate />
        ))}
      </More>
    </div>
  );
}
