import Link from "next/link";
import { ageIn, lifeSpan } from "@/lib/dates";
import { getMemory, onThisDay, recentMemories, totalCount, undatedCount, yearBuckets, type Bucket } from "@/lib/memories";
import { mediaUrl, pageContext } from "@/lib/page";
import { CoverTile, MemoryTile } from "@/components/MemoryTile";
import { nameFor } from "@/lib/names";
import { ChevronIcon, PlusIcon } from "@/components/Icons";
import { FirstSteps } from "@/components/FirstSteps";
import { isAdmin } from "@/lib/auth";

export default async function Home({ searchParams }: PageProps<"/">) {
  const welcome = (await searchParams).welcome === "1";
  const { db, viewer, settings, lang, t } = await pageContext();
  const [years, undated, total, today, recent, cover] = await Promise.all([
    yearBuckets(db),
    undatedCount(db),
    totalCount(db),
    onThisDay(db),
    recentMemories(db, 8),
    settings.coverMemoryId ? getMemory(db, settings.coverMemoryId) : Promise.resolve(null),
  ]);
  const span = lifeSpan(settings.born, settings.died);
  const coverSrc = cover?.kind === "photo" ? mediaUrl(cover.fullPath) : null;
  const firstPhoto = recent.find((card) => card.kind === "photo");
  // The admins' First steps list carries the "add the first photos" step itself.
  const steps = isAdmin(viewer) && !settings.onboardingDismissed;

  // Years grouped by decade, so a long life reads at a glance.
  const decades = new Map<number, Bucket[]>();
  for (const year of years) {
    const decade = Math.floor(year.key / 10) * 10;
    decades.set(decade, [...(decades.get(decade) ?? []), year]);
  }

  const intro = (
    <>
      <h1 className="font-display text-6xl leading-[0.95] md:text-8xl">{nameFor(settings, lang)}</h1>
      {settings.fullName && <p className="mt-3 text-lg font-medium opacity-80">{settings.fullName}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium tabular-nums opacity-75">
        {span && <span dir="ltr">{span}</span>}
        {span && total > 0 && <span aria-hidden="true">·</span>}
        {total > 0 && <span>{t.count.memories(total)}</span>}
      </div>
    </>
  );

  return (
    <div className="mx-auto max-w-6xl md:px-8">
      {coverSrc && cover ? (
        <section className="relative overflow-hidden md:mt-6 md:rounded-[28px]">
          <Link href={`/m/${cover.id}`} className="block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={coverSrc} alt={cover.text.slice(0, 120)} className="h-[62dvh] min-h-80 w-full object-cover md:h-[560px]" />
            <span className="scrim absolute inset-0" />
          </Link>
          <div className="rise pointer-events-none absolute inset-x-0 bottom-0 p-6 text-white md:p-10">{intro}</div>
        </section>
      ) : (
        <section className="rise px-4 pb-6 pt-12 md:px-0 md:pt-20">{intro}</section>
      )}

      <div className="px-4 md:px-0">
        {settings.about && <p className="words mt-8 max-w-2xl text-lg text-ink/80 md:text-xl">{settings.about}</p>}

        <FirstSteps
          db={db}
          settings={settings}
          viewer={viewer}
          t={t}
          total={total}
          coverHref={firstPhoto ? `/m/${firstPhoto.id}` : null}
          welcome={welcome}
          name={nameFor(settings, lang)}
        />

        {total === 0 && !steps && (
          <section className="mt-10 rounded-[24px] bg-card p-8 text-center ring-1 ring-line md:p-12">
            <h2 className="text-2xl font-semibold tracking-tight">{t.home.emptyTitle}</h2>
            <p className="mx-auto mt-3 max-w-md text-soft">{t.home.emptyBody}</p>
            <Link href="/add" className="btn-primary mt-7 inline-flex items-center gap-2 rounded-full px-6 py-3 font-medium">
              <PlusIcon size={18} strokeWidth={2.2} />
              {t.home.addFirst}
            </Link>
          </section>
        )}

        {today.length > 0 && (
          <section className="mt-12">
            <h2 className="mb-5 flex items-center gap-2 text-xl font-semibold tracking-tight">
              <span className="h-2 w-2 rounded-full bg-glow shadow-[0_0_12px_var(--glow)]" />
              {t.home.onThisDay}
            </h2>
            <div className="masonry">
              {today.map((card) => (
                <MemoryTile key={card.id} card={card} lang={lang} showDate />
              ))}
            </div>
          </section>
        )}

        {years.length > 0 && (
          <section className="mt-12">
            <h2 className="mb-6 text-xl font-semibold tracking-tight">{t.home.years}</h2>
            <div className="space-y-10">
              {[...decades.entries()].map(([decade, list]) => (
                <div key={decade}>
                  <h3 className="mb-3 text-sm font-medium text-soft">{t.home.decade(decade)}</h3>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4">
                    {list.map((year) => {
                      const age = ageIn(year.key, settings.born);
                      return (
                        <CoverTile
                          key={year.key}
                          href={`/year/${year.key}`}
                          thumbs={year.thumbs}
                          title={String(year.key)}
                          lines={[age !== null ? t.timeline.age(age) : "", t.count.memories(year.count)]}
                          tall
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {undated > 0 && (
          <Link
            href="/undated"
            className="mt-8 flex items-center justify-between rounded-[var(--radius)] bg-card px-5 py-4 ring-1 ring-line hover:shadow-[var(--shadow)]"
          >
            <span className="font-medium">{t.home.undated}</span>
            <span className="flex items-center gap-1 text-sm text-soft">
              {t.count.memories(undated)}
              <ChevronIcon size={16} />
            </span>
          </Link>
        )}

        {recent.length > 0 && total > 4 && (
          <section className="mt-14">
            <h2 className="mb-5 text-xl font-semibold tracking-tight">{t.home.recent}</h2>
            <div className="masonry">
              {recent.map((card) => (
                <MemoryTile key={card.id} card={card} lang={lang} showDate />
              ))}
            </div>
          </section>
        )}
        <div className="h-12" />
      </div>
    </div>
  );
}
