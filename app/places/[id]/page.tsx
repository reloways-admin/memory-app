import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { getPlace, placeMemories } from "@/lib/memories";
import { pageContext } from "@/lib/page";
import { MemoryTile } from "@/components/MemoryTile";
import { ChevronIcon } from "@/components/Icons";
import { EntityEditor } from "@/components/EntityEditor";
import { MakeShowButton } from "@/components/shows/MakeShowButton";

export default async function PlacePage({ params }: PageProps<"/places/[id]">) {
  const { id } = await params;
  const { db, viewer, lang, t } = await pageContext();
  const place = await getPlace(db, id);
  if (!place) notFound();
  const cards = await placeMemories(db, id);
  // A point on the map: the place's own, or the first photo here with a camera location.
  const located = cards.find((card) => card.lat !== null && card.lng !== null);
  const lat = place.lat ?? located?.lat ?? null;
  const lng = place.lng ?? located?.lng ?? null;
  const mapUrl =
    lat !== null && lng !== null
      ? `https://www.openstreetmap.org/?mlat=${lat.toFixed(5)}&mlon=${lng.toFixed(5)}#map=14/${lat.toFixed(5)}/${lng.toFixed(5)}`
      : `https://www.openstreetmap.org/search?query=${encodeURIComponent(place.name)}`;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <nav className="mb-6 text-sm text-soft">
        <Link href="/places" className="inline-flex items-center gap-1 hover:text-ink">
          <ChevronIcon dir="back" size={16} />
          {t.places.title}
        </Link>
      </nav>
      <header className="mb-10">
        <h1 className="font-display text-5xl font-medium">{place.name}</h1>
        <p className="mt-2 text-sm text-faint">
          {t.count.memories(cards.length)} ·{" "}
          <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:text-ink hover:underline">
            {t.places.map}
          </a>
        </p>
        {place.about && <p className="words mt-5 max-w-prose text-lg leading-relaxed">{place.about}</p>}
        {cards.length > 0 && (
          <div className="mt-5">
            <MakeShowButton
              label={t.shows.fromHere}
              title={place.name}
              memoryIds={cards.filter((card) => card.kind !== "video").map((card) => card.id)}
            />
          </div>
        )}
      </header>
      <div className="masonry">
        {cards.map((card) => (
          <MemoryTile key={card.id} card={card} lang={lang} showDate />
        ))}
      </div>
      <div className="mt-14 max-w-xl">
        <EntityEditor kind="place" lang={lang} canDelete={isAdmin(viewer)} value={{ id: place.id, name: place.name, about: place.about }} />
      </div>
    </div>
  );
}
