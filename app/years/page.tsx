import Link from "next/link";
import { mediaUrl, pageContext } from "@/lib/page";
import { askFor, settledAnswer } from "@/lib/years";
import { YearList } from "@/components/years/YearList";
import { TitleRow } from "@/components/BackButton";
import { CheckIcon } from "@/components/Icons";

export async function generateMetadata() {
  const { t } = await pageContext({ quiet: true });
  return { title: t.years.title };
}

/**
 * "Which year?" for the person asked (lib/years.ts): every photo of a printed photo in one list, each
 * with its year, sent once at the end. It opens for everyone, also for whoever sees only the selection:
 * it shows only the photos they were asked about.
 */
export default async function YearsPage() {
  const { db, viewer, lang, t, settings } = await pageContext({ quiet: true });
  const y = t.years;
  const ask = await askFor(db, viewer.id);
  const born = settings.born ? Number.parseInt(settings.born.slice(0, 4), 10) : NaN;
  const fromDecade = Number.isFinite(born) ? Math.floor(born / 10) * 10 : 1940;
  const back = { href: "/", label: t.common.back };

  if (!ask || ask.items.length === 0) {
    return (
      <div className="mx-auto max-w-xl px-4 py-8">
        <TitleRow title={y.title} back={back} />
        <p className="mt-6 text-soft">{y.none}</p>
      </div>
    );
  }

  // Sent: a thank-you with what they said; the years are on the site.
  if (ask.sentAt) {
    const sum = { same: 0, changed: 0, unknown: 0 };
    for (const item of ask.items) sum[settledAnswer(item)]++;
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-14 text-center">
        <span className="grid size-18 place-items-center rounded-full bg-glow-soft text-glow">
          <CheckIcon size={34} strokeWidth={2.4} />
        </span>
        <h1 className="mt-5 font-display text-4xl font-medium">{y.thanks}</h1>
        <p className="mt-3 max-w-md text-lg text-soft">{y.thanksText(sum.same, sum.changed, sum.unknown)}</p>
        {ask.askedByName && <p className="mt-2 max-w-md text-sm text-faint">{y.thanksNote(ask.askedByName)}</p>}
        <Link href="/" className="mt-8 rounded-full bg-card px-6 py-3 font-medium ring-1 ring-line hover:ring-ink/30">
          {y.home}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl px-4 pb-16 pt-8">
      {ask.askedByName && <p className="text-xs font-semibold uppercase tracking-wide text-soft">{y.from(ask.askedByName)}</p>}
      <TitleRow title={y.title} back={back} className="font-display text-3xl font-medium md:text-4xl" />
      <p className="mt-3 text-soft">{y.intro}</p>
      <YearList
        lang={lang}
        askId={ask.id}
        askedByName={ask.askedByName}
        fromDecade={fromDecade}
        items={ask.items.map((item) => ({
          memoryId: item.memoryId,
          src: mediaUrl(item.full ?? item.thumb),
          width: item.width,
          height: item.height,
          shownYear: item.shownYear,
          shownFromAi: item.shownFromAi,
          answer: item.answer,
          year: item.year,
        }))}
      />
    </div>
  );
}
