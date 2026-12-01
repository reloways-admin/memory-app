import Link from "next/link";
import { listShows } from "@/lib/slideshows";
import { mediaUrl, pageContext } from "@/lib/page";
import { MakeShowButton } from "@/components/shows/MakeShowButton";
import { PlayIcon } from "@/components/Icons";
import { TitleRow } from "@/components/BackButton";

/** All slideshows, with a way to start a new one. */
export default async function ShowsPage() {
  const { db, t } = await pageContext();
  const shows = await listShows(db);
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-8">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <TitleRow title={t.shows.title} className="font-display text-5xl md:text-6xl" back={{ href: "/", label: t.common.back }} />
          <p className="mt-3 max-w-xl text-soft">{t.shows.intro}</p>
        </div>
        <MakeShowButton label={t.shows.new} title={t.shows.newTitle} primary />
      </header>
      {shows.length === 0 ? (
        <p className="text-soft">{t.shows.empty}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {shows.map((show) => {
            const cover = mediaUrl(show.cover);
            return (
              <li key={show.id} className="overflow-hidden rounded-[var(--radius)] bg-card ring-1 ring-line">
                <Link href={`/shows/${show.id}/play`} className="zoom group relative block aspect-video bg-ink">
                  {cover && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cover} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-90" />
                  )}
                  <span className="scrim absolute inset-0" />
                  <span className="absolute inset-0 m-auto flex h-14 w-14 items-center justify-center rounded-full bg-white/90 text-black shadow-lg">
                    <PlayIcon size={22} />
                  </span>
                </Link>
                <div className="flex items-start justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="truncate text-lg font-semibold tracking-tight" dir="auto">
                      {show.title}
                    </p>
                    <p className="text-xs text-faint">
                      {t.shows.slides(show.count)}
                      {show.authorName ? ` · ${t.shows.by(show.authorName)}` : ""}
                    </p>
                  </div>
                  <Link href={`/shows/${show.id}`} className="shrink-0 rounded-full px-3 py-1.5 text-sm font-medium text-soft ring-1 ring-line hover:text-ink">
                    {t.shows.edit}
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
