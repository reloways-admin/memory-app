"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { deleteShow, fillShow, saveShow, suggestShow } from "@/app/actions";
import type { ShowIdeas } from "@/lib/ai";
import { ShowAccess } from "./ShowAccess";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { shuffled } from "@/lib/poster";
import { fillCount } from "@/lib/show-video";
import { PlayIcon, QuoteIcon } from "../Icons";

export type Candidate = {
  id: string;
  kind: "photo" | "story";
  thumb: string | null;
  title: string | null;
  text: string;
  date: string | null;
  year: number | null;
  /** Its place in time, to put the slides in order ("1987-05-03-…"); null without a year. */
  when: string | null;
  personIds: string[];
};

/** The lengths the AI can fill a slideshow to, in minutes. */
const FILL_MINUTES = [30, 60, 90] as const;

type Slide = { memoryId: string; caption: string };

/**
 * Making a slideshow: the chosen slides in order (drag, the arrows, in time or shuffled), each with
 * words for this show only if wanted, and below them every photo and story to choose from, by year
 * or person. The AI may suggest photos, or fill the slideshow to a length; it can be downloaded as a
 * video (app/shows/[id]/video).
 */
export function ShowEditor({
  lang,
  show,
  initialSlides,
  candidates,
  people,
  canDelete,
  access = null,
  aiOn = false,
}: {
  lang: Lang;
  show: { id: string; title: string; seconds: number; showWords: boolean; showDates: boolean; motion: boolean };
  initialSlides: { memoryId: string; caption: string | null }[];
  candidates: Candidate[];
  people: { id: string; name: string }[];
  canDelete: boolean;
  /** For its maker: who sees it (components/shows/ShowAccess.tsx). */
  access?: { visibility: "private" | "chosen" | "all"; chosen: string[]; members: { id: string; name: string }[] } | null;
  /** The AI is on: it may suggest photos to add, an order and a title. */
  aiOn?: boolean;
}) {
  const t = MESSAGES[lang];
  const router = useRouter();
  const [title, setTitle] = useState(show.title);
  const [seconds, setSeconds] = useState(show.seconds);
  const [showWords, setShowWords] = useState(show.showWords);
  const [showDates, setShowDates] = useState(show.showDates);
  const [motion, setMotion] = useState(show.motion);
  const [slides, setSlides] = useState<Slide[]>(initialSlides.map((slide) => ({ memoryId: slide.memoryId, caption: slide.caption ?? "" })));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [year, setYear] = useState<string>("");
  const [person, setPerson] = useState<string>("");
  const [dragging, setDragging] = useState<number | null>(null);
  const [state, setState] = useState<"idle" | "saved" | "error">("idle");
  const [ideas, setIdeas] = useState<ShowIdeas | null>(null);
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState(false);
  const ask = async () => {
    setAsking(true);
    setAskError(false);
    const result = await suggestShow(show.id, lang).catch(() => ({ ok: false as const, error: "failed" }));
    setAsking(false);
    if (result.ok) setIdeas(result.ideas);
    else setAskError(true);
  };
  const [fillMinutes, setFillMinutes] = useState<number>(60);
  const [filling, setFilling] = useState(false);
  const [fillNote, setFillNote] = useState<string | null>(null);
  const [fillError, setFillError] = useState(false);
  const addIdeas = (ids: string[]) => {
    setSlides((current) => [...current, ...ids.filter((id) => !current.some((slide) => slide.memoryId === id)).map((memoryId) => ({ memoryId, caption: "" }))]);
    setState("idle");
  };
  const [pending, start] = useTransition();
  const byId = useMemo(() => new Map(candidates.map((candidate) => [candidate.id, candidate])), [candidates]);
  const inShow = new Set(slides.map((slide) => slide.memoryId));
  const fill = async () => {
    const count = fillCount(fillMinutes, seconds, slides.length);
    setFillError(false);
    if (count <= 0) {
      setFillNote(t.shows.ai.full);
      return;
    }
    setFilling(true);
    setFillNote(null);
    const result = await fillShow({ id: show.id, slideIds: slides.map((slide) => slide.memoryId), count }).catch(() => ({ ok: false as const, error: "failed" }));
    setFilling(false);
    if (!result.ok) {
      setFillError(true);
      return;
    }
    const fresh = result.ids.filter((id) => byId.has(id) && !inShow.has(id));
    addIdeas(fresh);
    setFillNote(fresh.length ? t.shows.ai.filled(fresh.length) : t.shows.ai.none);
  };

  const years = useMemo(
    () => [...new Set(candidates.map((candidate) => candidate.year).filter((value): value is number => value !== null))].sort((a, b) => a - b),
    [candidates],
  );
  const shown = candidates.filter(
    (candidate) => (!year || String(candidate.year) === year) && (!person || candidate.personIds.includes(person)),
  );

  function move(from: number, to: number) {
    if (to < 0 || to >= slides.length || from === to) return;
    setSlides((list) => {
      const next = [...list];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
    setState("idle");
  }

  /** The slides in time (those without a year at the end), or shuffled anew. */
  function reorder(how: "time" | "shuffle") {
    setSlides((list) => {
      if (how === "shuffle") return shuffled(list.length, Math.floor(Math.random() * 2 ** 31) + 1).map((n) => list[n]);
      const when = (slide: Slide) => byId.get(slide.memoryId)?.when ?? null;
      return [...list].sort((a, b) => {
        const x = when(a);
        const y = when(b);
        if (x === y) return 0;
        if (x === null) return 1;
        if (y === null) return -1;
        return x < y ? -1 : 1;
      });
    });
    setState("idle");
  }

  function save(then?: () => void) {
    start(async () => {
      const result = await saveShow({
        id: show.id,
        title: title.trim() || show.title,
        seconds,
        showWords,
        showDates,
        motion,
        slides: slides.map((slide) => ({ memoryId: slide.memoryId, caption: slide.caption.trim() || null })),
      });
      setState(result.ok ? "saved" : "error");
      if (result.ok) {
        router.refresh();
        then?.();
      }
    });
  }

  const toggle = (label: string, value: boolean, set: (value: boolean) => void) => (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={value} onChange={(event) => { set(event.target.checked); setState("idle"); }} className="h-4 w-4 accent-[var(--ink)]" />
      {label}
    </label>
  );

  return (
    <div className="space-y-10">
      <section className="space-y-5 rounded-[24px] bg-card p-5 ring-1 ring-line">
        <label className="block">
          <span className="mb-1.5 block text-sm text-soft">{t.shows.titleLabel}</span>
          <input
            value={title}
            onChange={(event) => { setTitle(event.target.value); setState("idle"); }}
            maxLength={120}
            dir="auto"
            className="field text-lg font-semibold"
          />
        </label>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <label className="flex items-center gap-3 text-sm">
            <input
              type="range"
              min={3}
              max={60}
              value={seconds}
              onChange={(event) => { setSeconds(Number(event.target.value)); setState("idle"); }}
              className="accent-[var(--ink)]"
            />
            {t.shows.seconds(seconds)}
          </label>
          {toggle(t.shows.showWords, showWords, setShowWords)}
          {toggle(t.shows.showDates, showDates, setShowDates)}
          {toggle(t.shows.motion, motion, setMotion)}
        </div>
      </section>

      {access && <ShowAccess lang={lang} showId={show.id} initial={access} />}

      {aiOn && (
        <section className="rounded-[24px] bg-glow-soft/60 p-5 ring-1 ring-glow/30">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">{t.shows.ai.title}</h2>
              <p className="mt-1 max-w-xl text-sm text-soft">{t.shows.ai.help}</p>
            </div>
            <button type="button" disabled={asking} onClick={() => void ask()} className="btn-primary rounded-full px-5 py-2 text-sm font-medium disabled:opacity-50">
              {asking ? t.shows.ai.thinking : ideas ? t.shows.ai.again : t.shows.ai.button}
            </button>
          </div>
          {askError && <p className="mt-3 text-sm text-red-600">{t.common.error}</p>}
          {ideas && (
            <div className="mt-4 space-y-4">
              {ideas.advice && (
                <p dir="auto" className="text-[15px] leading-relaxed">
                  {ideas.advice}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {ideas.title && ideas.title !== title && (
                  <button
                    type="button"
                    onClick={() => {
                      setTitle(ideas.title);
                      setState("idle");
                    }}
                    className="rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/40"
                  >
                    {t.shows.ai.useTitle(ideas.title)}
                  </button>
                )}
                {ideas.order.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      // The AI's order for what is in the show now; anything it left out stays at the end.
                      const rank = new Map(ideas.order.map((id, index) => [id, index]));
                      setSlides((current) => [...current].sort((a, b) => (rank.get(a.memoryId) ?? 1e9) - (rank.get(b.memoryId) ?? 1e9)));
                      setState("idle");
                    }}
                    className="rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/40"
                  >
                    {t.shows.ai.order}
                  </button>
                )}
                {ideas.add.some((item) => !inShow.has(item.id)) && (
                  <button
                    type="button"
                    onClick={() => addIdeas(ideas.add.map((item) => item.id))}
                    className="rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/40"
                  >
                    {t.shows.ai.addAll(ideas.add.filter((item) => !inShow.has(item.id)).length)}
                  </button>
                )}
              </div>
              {ideas.add.length === 0 ? (
                <p className="text-sm text-soft">{t.shows.ai.none}</p>
              ) : (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {ideas.add.map((item) => {
                    const card = byId.get(item.id);
                    if (!card) return null;
                    const added = inShow.has(item.id);
                    return (
                      <li key={item.id} className={`overflow-hidden rounded-[16px] bg-card ring-1 ring-line ${added ? "opacity-60" : ""}`}>
                        {card.thumb ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={card.thumb} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" />
                        ) : (
                          <p dir="auto" className="line-clamp-4 aspect-[4/3] bg-glow-soft p-3 text-sm">
                            {card.title || card.text}
                          </p>
                        )}
                        <div className="space-y-2 p-2.5">
                          <p className="text-[11px] text-faint">{card.date}</p>
                          <p dir="auto" className="text-[13px] leading-snug">
                            {item.why}
                          </p>
                          <button
                            type="button"
                            disabled={added}
                            onClick={() => addIdeas([item.id])}
                            className="w-full rounded-full bg-ink py-1.5 text-xs font-semibold text-paper disabled:bg-raised disabled:text-soft"
                          >
                            {added ? t.shows.inShow : t.shows.ai.add}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
          <div className="mt-5 border-t border-glow/25 pt-4">
            <h3 className="font-semibold">{t.shows.ai.fill}</h3>
            <p className="mt-1 max-w-xl text-sm text-soft">{t.shows.ai.fillHelp}</p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <div role="radiogroup" aria-label={t.shows.ai.fill} className="inline-flex rounded-full bg-paper p-1 ring-1 ring-line">
                {FILL_MINUTES.map((minutes) => (
                  <button
                    key={minutes}
                    type="button"
                    role="radio"
                    aria-checked={fillMinutes === minutes}
                    onClick={() => {
                      setFillMinutes(minutes);
                      setFillNote(null);
                    }}
                    className={`rounded-full px-4 py-1.5 text-sm font-medium ${fillMinutes === minutes ? "bg-ink text-paper" : "text-soft hover:text-ink"}`}
                  >
                    {t.shows.length(minutes * 60)}
                  </button>
                ))}
              </div>
              <button type="button" disabled={filling} onClick={() => void fill()} className="btn-primary rounded-full px-5 py-2 text-sm font-medium disabled:opacity-50">
                {filling ? t.shows.ai.filling : t.shows.ai.fillButton}
              </button>
            </div>
            {fillNote && (
              <p className="mt-3 text-sm" aria-live="polite">
                {fillNote}
              </p>
            )}
            {fillError && <p className="mt-3 text-sm text-red-600">{t.common.error}</p>}
          </div>
        </section>
      )}

      <section>
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 className="me-auto flex flex-wrap items-baseline gap-x-3 text-xl font-semibold tracking-tight">
            {t.shows.chosen}
            <span className="text-sm font-medium text-soft">
              {t.shows.slides(slides.length)}
              {slides.length > 0 && ` · ${t.shows.length(slides.length * seconds)}`}
            </span>
          </h2>
          {slides.length > 1 && (
            <div className="flex gap-2">
              <button type="button" onClick={() => reorder("time")} className="rounded-full bg-card px-4 py-1.5 text-sm font-medium ring-1 ring-line hover:ring-ink/40">
                {t.shows.byTime}
              </button>
              <button type="button" onClick={() => reorder("shuffle")} className="rounded-full bg-card px-4 py-1.5 text-sm font-medium ring-1 ring-line hover:ring-ink/40">
                {t.shows.shuffle}
              </button>
            </div>
          )}
        </div>
        {slides.length === 0 ? (
          <p className="rounded-[20px] bg-card p-6 text-soft ring-1 ring-line">{t.shows.chosenEmpty}</p>
        ) : (
          <ol className="space-y-2">
            {slides.map((slide, index) => {
              const card = byId.get(slide.memoryId);
              if (!card) return null;
              return (
                <li
                  key={slide.memoryId}
                  draggable
                  onDragStart={() => setDragging(index)}
                  onDragOver={(event) => {
                    event.preventDefault();
                    if (dragging !== null && dragging !== index) {
                      move(dragging, index);
                      setDragging(index);
                    }
                  }}
                  onDragEnd={() => setDragging(null)}
                  className={`flex items-start gap-3 rounded-[18px] bg-card p-3 ring-1 ring-line ${dragging === index ? "opacity-60" : ""}`}
                >
                  <span className="mt-3 w-6 shrink-0 cursor-grab text-center text-sm font-semibold tabular-nums text-faint" aria-hidden="true">
                    {index + 1}
                  </span>
                  <div className="print h-16 w-16 shrink-0 sm:h-20 sm:w-20">
                    {card.thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={card.thumb} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-glow-soft text-glow">
                        <QuoteIcon size={20} />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-faint">{card.date ?? ""}</p>
                    <textarea
                      dir={slide.caption || !/[֐-׿]/.test(card.text) ? "auto" : "rtl"}
                      value={slide.caption}
                      onChange={(event) => {
                        const value = event.target.value;
                        setSlides((list) => list.map((item, n) => (n === index ? { ...item, caption: value } : item)));
                        setState("idle");
                      }}
                      placeholder={[card.title, card.text].filter(Boolean).join(" · ") || t.shows.captionPlaceholder}
                      rows={2}
                      maxLength={2000}
                      title={t.shows.captionHelp}
                      className="field mt-1 resize-none text-sm leading-snug"
                    />
                  </div>
                  <div className="flex shrink-0 flex-col items-center gap-1 text-soft">
                    <button type="button" onClick={() => move(index, index - 1)} disabled={index === 0} aria-label={t.shows.moveUp} className="rounded-full p-1.5 hover:bg-raised disabled:opacity-30">
                      ↑
                    </button>
                    <button type="button" onClick={() => move(index, index + 1)} disabled={index === slides.length - 1} aria-label={t.shows.moveDown} className="rounded-full p-1.5 hover:bg-raised disabled:opacity-30">
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => { setSlides((list) => list.filter((_, n) => n !== index)); setState("idle"); }}
                      aria-label={t.shows.remove}
                      className="rounded-full p-1.5 hover:bg-raised hover:text-red-600"
                    >
                      ×
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        <p className="mt-2 text-xs text-faint">{t.shows.captionHelp}</p>
        {slides.length > 0 && (
          // On a phone the bar below has no room for it; the video is made best on a computer anyway.
          <button
            type="button"
            disabled={pending}
            onClick={() => save(() => router.push(`/shows/${show.id}/video`))}
            className="mt-4 rounded-full px-5 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/40 disabled:opacity-40 sm:hidden"
          >
            {t.shows.video}
          </button>
        )}
      </section>

      <section>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h2 className="me-auto text-xl font-semibold tracking-tight">{t.shows.add}</h2>
          <select value={year} onChange={(event) => setYear(event.target.value)} className="field w-auto py-2 text-sm">
            <option value="">{t.shows.filterYear}</option>
            {years.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
          {people.length > 0 && (
            <select value={person} onChange={(event) => setPerson(event.target.value)} className="field w-auto py-2 text-sm">
              <option value="">{t.shows.filterPerson}</option>
              {people.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={selected.size === 0}
            onClick={() => {
              // Added in time order, after what is already there.
              const chosen = candidates.filter((candidate) => selected.has(candidate.id) && !inShow.has(candidate.id));
              setSlides((list) => [...list, ...chosen.map((candidate) => ({ memoryId: candidate.id, caption: "" }))]);
              setSelected(new Set());
              setState("idle");
            }}
            className="btn-primary rounded-full px-5 py-2 text-sm font-medium disabled:opacity-40"
          >
            {t.shows.addSelected(selected.size)}
          </button>
        </div>
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
          {shown.map((candidate) => {
            const already = inShow.has(candidate.id);
            const on = selected.has(candidate.id);
            return (
              <li key={candidate.id}>
                <button
                  type="button"
                  disabled={already}
                  aria-pressed={on}
                  onClick={() =>
                    setSelected((set) => {
                      const next = new Set(set);
                      if (next.has(candidate.id)) next.delete(candidate.id);
                      else next.add(candidate.id);
                      return next;
                    })
                  }
                  className={`print relative block aspect-square w-full ${on ? "ring-4 ring-ink" : ""} ${already ? "opacity-40" : ""}`}
                >
                  {candidate.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={candidate.thumb} alt={candidate.text.slice(0, 80)} loading="lazy" className="h-full w-full object-cover" />
                  ) : (
                    <span dir="auto" className="flex h-full w-full items-center justify-center bg-glow-soft p-2 text-center text-xs leading-tight">
                      {candidate.title || candidate.text.slice(0, 60)}
                    </span>
                  )}
                  {on && <span className="absolute end-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-ink text-xs text-paper">✓</span>}
                  {already && <span className="absolute inset-x-0 bottom-0 bg-black/55 py-0.5 text-center text-[10px] text-white">{t.shows.inShow}</span>}
                </button>
                {candidate.date && <p className="mt-1 truncate text-[11px] text-faint">{candidate.date}</p>}
              </li>
            );
          })}
        </ul>
      </section>

      <div className="safe-bottom sticky bottom-24 z-20 flex flex-wrap items-center gap-3 rounded-[20px] bg-paper/95 p-3 shadow-[var(--shadow-lift)] ring-1 ring-line backdrop-blur md:bottom-4">
        <button type="button" disabled={pending} onClick={() => save()} className="btn-primary rounded-full px-6 py-2.5 font-medium disabled:opacity-50">
          {t.shows.save}
        </button>
        <button
          type="button"
          disabled={pending || slides.length === 0}
          onClick={() => save(() => router.push(`/shows/${show.id}/play`))}
          className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 font-medium ring-1 ring-line hover:ring-ink/40 disabled:opacity-40"
        >
          <PlayIcon size={14} />
          {t.shows.play}
        </button>
        <button
          type="button"
          disabled={pending || slides.length === 0}
          onClick={() => save(() => router.push(`/shows/${show.id}/video`))}
          className="hidden rounded-full px-5 py-2.5 font-medium ring-1 ring-line hover:ring-ink/40 disabled:opacity-40 sm:inline-block"
        >
          {t.shows.video}
        </button>
        {state === "saved" && <span className="text-sm text-soft">{t.shows.saved}</span>}
        {state === "error" && <span className="text-sm text-red-600">{t.common.error}</span>}
        <span className="ms-auto flex items-center gap-4 text-sm">
          <Link href="/shows" className="text-soft hover:text-ink">
            {t.shows.title}
          </Link>
          {canDelete && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm(t.shows.confirmDelete)) start(() => deleteShow(show.id));
              }}
              className="text-faint hover:text-red-600"
            >
              {t.common.delete}
            </button>
          )}
        </span>
      </div>
    </div>
  );
}
