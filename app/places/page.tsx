import Link from "next/link";
import { listPlaces } from "@/lib/memories";
import { mediaUrl, pageContext } from "@/lib/page";
import { AddPlaceForm } from "@/components/AddPersonForm";
import { PlaceIcon } from "@/components/Icons";
import { TitleRow } from "@/components/BackButton";

export default async function PlacesPage() {
  const { db, lang, t } = await pageContext();
  const places = await listPlaces(db);
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <header className="mb-8">
        <TitleRow title={t.places.title} back={{ href: "/", label: t.common.back }} />
        <p className="mt-2 text-soft">{t.places.intro}</p>
      </header>
      {places.length === 0 && <p className="mb-8 text-soft">{t.places.empty}</p>}
      <ul className="grid gap-4 sm:grid-cols-2">
        {places.map((place) => {
          const thumb = mediaUrl(place.thumb);
          return (
            <li key={place.id}>
              <Link href={`/places/${place.id}`} className="group flex items-center gap-4 rounded-2xl border border-line bg-card p-3 hover:border-ink">
                <div className="print w-20 shrink-0 p-1">
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumb} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                  ) : (
                    <div className="flex aspect-square w-full items-center justify-center bg-glow-soft text-glow">
                      <PlaceIcon size={26} />
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate font-display text-lg group-hover:text-glow">{place.name}</p>
                  <p className="text-xs text-faint">
                    {t.count.memories(place.count)}
                    {place.firstYear ? ` · ${t.people.years(place.firstYear, place.lastYear ?? place.firstYear)}` : ""}
                  </p>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="mt-10 max-w-md">
        <AddPlaceForm lang={lang} />
      </div>
    </div>
  );
}
