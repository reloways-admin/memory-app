import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { maybeTranslated, mediaUrl, pageContext } from "@/lib/page";
import { overview } from "@/lib/years";
import { photoName } from "@/lib/year-by";
import { TitleRow } from "@/components/BackButton";
import { YearAnswerButton } from "@/components/years/YearAnswerButton";
import { SelectionToggle } from "@/components/years/SelectionToggle";

export async function generateMetadata() {
  const { t } = await pageContext();
  return { title: t.years.answersTitle };
}

/**
 * The family's answers about the years (lib/years.ts), for admins: who was asked and who sent, how many
 * years were right, changed or not known; every year an answer put in, each one can be taken back; and
 * the photos two people gave different years, to choose.
 */
export default async function YearAnswersPage() {
  const { db, viewer, lang, t } = await pageContext();
  if (!isAdmin(viewer)) notFound();
  const y = t.years;
  const data = await overview(db);
  // The photos' names (a title, or else their first words) in the reader's language, where a
  // translation is kept (no new one is made here).
  const named = data.moves.filter((move) => move.title || move.text.trim()).map((move) => ({ id: move.memoryId, title: move.title, text: move.text }));
  const titles = new Map((await maybeTranslated(db, named, lang, true)).map((card) => [card.id, photoName(card)]));
  const thumb = (path: string | null) =>
    path ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={mediaUrl(path) ?? undefined} alt="" className="size-16 shrink-0 rounded-[10px] bg-raised object-cover" />
    ) : (
      <span className="size-16 shrink-0 rounded-[10px] bg-raised" />
    );

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 md:px-8">
      <TitleRow title={y.answersTitle} back={{ href: "/years/ask", label: t.common.back }} />
      {data.asks.length === 0 ? (
        <p className="mt-6 text-soft">{y.noAnswers}</p>
      ) : (
        <>
          <div className="mt-6 grid grid-cols-3 rounded-[18px] bg-card py-4 text-center ring-1 ring-line">
            {(
              [
                [data.counts.same, y.countSame],
                [data.counts.changed, y.countChanged],
                [data.counts.unknown, y.countUnknown],
              ] as const
            ).map(([n, label]) => (
              <div key={label}>
                <p className="font-display text-3xl font-medium tabular-nums">{n}</p>
                <p className="text-sm text-soft">{label}</p>
              </div>
            ))}
          </div>

          <section className="mt-8">
            <h2 className="mb-2 text-sm font-semibold text-soft">{y.asked}</h2>
            <ul className="divide-y divide-line rounded-[18px] bg-card ring-1 ring-line">
              {data.asks.map((ask) => (
                <li key={ask.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{ask.name}</span>
                    <span className="block text-sm text-soft">
                      {y.photos(ask.count)} · {ask.sentAt ? `${y.statusSent} ${formatDate({ precision: "day", approx: false, year: ask.sentAt.getFullYear(), month: ask.sentAt.getMonth() + 1, day: ask.sentAt.getDate() }, lang)}` : y.statusWaiting}
                    </span>
                  </span>
                  {!ask.sentAt && <YearAnswerButton act="cancel" askId={ask.id} label={y.cancel} error={y.error} className="rounded-full px-3 py-1.5 text-sm font-medium text-soft hover:text-ink" />}
                </li>
              ))}
            </ul>
          </section>

          {data.conflicts.length > 0 && (
            <section className="mt-8">
              <h2 className="mb-2 text-sm font-semibold text-soft">{y.conflictsTitle}</h2>
              <ul className="flex flex-col gap-3">
                {data.conflicts.map((conflict) => (
                  <li key={conflict.memoryId} className="flex gap-3 rounded-[18px] bg-glow-soft p-3">
                    <Link href={`/m/${conflict.memoryId}`}>{thumb(conflict.thumb)}</Link>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-soft">{y.conflictNow(conflict.now)}</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {conflict.options.map((option) => (
                          <YearAnswerButton
                            key={option.askId}
                            act="choose"
                            askId={option.askId}
                            memoryId={conflict.memoryId}
                            label={`${option.year} · ${option.by}`}
                            error={y.error}
                            className="rounded-full bg-card px-3.5 py-2 text-sm font-medium tabular-nums ring-1 ring-line hover:ring-ink/40"
                          />
                        ))}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data.moves.length > 0 && (
            <section className="mt-8">
              <h2 className="text-sm font-semibold text-soft">{y.movesTitle}</h2>
              <p className="mb-2 mt-0.5 text-sm text-faint">{y.toSelectionNote}</p>
              <ul className="flex flex-col gap-2">
                {data.moves.map((move) => (
                  <li key={`${move.askId}-${move.memoryId}`} className={`flex items-center gap-3 rounded-[18px] bg-card p-3 ring-1 ring-line ${move.outcome === "undone" ? "opacity-60" : ""}`}>
                    <Link href={`/m/${move.memoryId}`}>{thumb(move.thumb)}</Link>
                    <div className="min-w-0 flex-1">
                      {/* The photo as it is now: its name and its date; the answer that put the year in, small below. */}
                      {titles.get(move.memoryId) && <p className="truncate font-medium">{titles.get(move.memoryId)}</p>}
                      <p className={titles.get(move.memoryId) ? "text-sm tabular-nums text-ink" : "font-medium tabular-nums"}>{formatDate(move.date, lang) ?? t.time.undated}</p>
                      <p className="text-xs text-soft">{y.answerOf(move.by, move.changed ? y.moveChanged(move.from, move.to) : y.moveSame(move.to))}</p>
                      {/* Someone put another date on it afterwards (lib/year-by.ts): that one stands now. */}
                      {move.later && <p className="text-xs text-soft">{y.changedLater}</p>}
                      <SelectionToggle memoryId={move.memoryId} calm={move.calm} labels={{ inSelection: y.inSelection, out: y.outOfSelection, add: y.toSelection, error: y.error }} />
                    </div>
                    {move.later ? null : move.outcome === "applied" ? (
                      <YearAnswerButton act="undo" askId={move.askId} memoryId={move.memoryId} label={y.undoMove} error={y.error} className="shrink-0 rounded-full px-3 py-1.5 text-sm font-medium text-soft ring-1 ring-line hover:text-ink" />
                    ) : (
                      <span className="shrink-0 text-sm text-faint">{y.undone}</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
