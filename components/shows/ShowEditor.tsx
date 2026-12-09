"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { deleteShow, fillShow, saveShow, setShowAccess, suggestShow } from "@/app/actions";
import type { ShowIdeas } from "@/lib/ai";
import { ShowAccess, type AccessValue } from "./ShowAccess";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { shuffled } from "@/lib/poster";
import { clock, fillCount, videoParts } from "@/lib/show-video";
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

/** The lengths to aim for (and that the AI can fill to), in minutes. */
const TARGET_MINUTES = [30, 60, 90] as const;

type Slide = { memoryId: string; caption: string };

const accessKey = (value: AccessValue) => `${value.visibility}:${[...value.chosen].sort().join(",")}`;

/**
 * Making a slideshow. On top its title and settings (who sees it among them), then the length: how
 * long it runs, as words and as a clock, toward a length to aim for, with how many slides are
 * missing (and the AI to fill them). Below, side by side on a computer and as two switches on a
 * phone: the slides in order (drag, the arrows, in time or shuffled, words for this show only) and
 * every photo and story to tap in or out. It can be played and downloaded as a video
 * (app/shows/[id]/video).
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
  /** The AI is on: it may suggest photos to add, an order and a title, and fill to a length. */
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
  const [seeing, setSeeing] = useState<AccessValue>({ visibility: access?.visibility ?? "private", chosen: access?.chosen ?? [] });
  const [seeingSaved, setSeeingSaved] = useState(() => accessKey({ visibility: access?.visibility ?? "private", chosen: access?.chosen ?? [] }));
  const [pane, setPane] = useState<"show" | "add">("show");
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
  const [target, setTarget] = useState<number>(60);
  const [filling, setFilling] = useState(false);
  const [fillNote, setFillNote] = useState<string | null>(null);
  const [fillError, setFillError] = useState(false);
  const addIdeas = (ids: string[]) => {
    setSlides((current) => [...current, ...ids.filter((id) => !current.some((slide) => slide.memoryId === id)).map((memoryId) => ({ memoryId, caption: "" }))]);
    setState("idle");
  };
  const [pending, start] = useTransition();
  const byId = useMemo(() => new Map(candidates.map((candidate) => [candidate.id, candidate])), [candidates]);
  /** Where each memory stands in the slideshow, from 1. */
  const position = new Map(slides.map((slide, index) => [slide.memoryId, index + 1]));
  const fill = async () => {
    const count = fillCount(target, seconds, slides.length);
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
    const fresh = result.ids.filter((id) => byId.has(id) && !position.has(id));
    addIdeas(fresh);
    setFillNote(fresh.length ? t.shows.ai.filled(fresh.length) : t.shows.ai.none);
  };

  // The length: the video's own (with its title and closing cards), and how far from the aim.
  const count = slides.length;
  const total = count ? videoParts(count, seconds).total : 0;
  const need = Math.ceil((target * 60) / seconds);
  const targetLabel = t.shows.length(target * 60);
  const status = count < need ? t.shows.meter.toGo(need - count, targetLabel) : count === need ? t.shows.meter.reached(targetLabel) : t.shows.meter.over(targetLabel, need);
  const lengthText = count ? t.shows.length(total) : clock(0);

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

  /** A tap on a photo to choose from: in at the end, or out again. */
  function toggleSlide(id: string) {
    setSlides((list) => (list.some((slide) => slide.memoryId === id) ? list.filter((slide) => slide.memoryId !== id) : [...list, { memoryId: id, caption: "" }]));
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
      let ok = result.ok;
      // Who sees it is saved with it, only when it changed.
      if (ok && access && accessKey(seeing) !== seeingSaved) {
        ok = (await setShowAccess({ id: show.id, visibility: seeing.visibility, memberIds: seeing.chosen })).ok;
        if (ok) setSeeingSaved(accessKey(seeing));
      }
      setState(ok ? "saved" : "error");
      if (ok) {
        router.refresh();
        then?.();
      }
    });
  }

  const toggle = (label: string, value: boolean, set: (value: boolean) => void) => (
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={value} onChange={(event) => { set(event.target.checked); setState("idle"); }} className="h-4 w-4 accent-[var(--ink)]" />
      {label}
    </label>
  );
  const quiet = "rounded-full bg-card px-4 py-1.5 text-sm font-medium ring-1 ring-line hover:ring-ink/40";

  return (
    <div className="space-y-8">
      <header className="space-y-4">
        <input
          value={title}
          onChange={(event) => { setTitle(event.target.value); setState("idle"); }}
          maxLength={120}
          dir="auto"
          aria-label={t.shows.titleLabel}
          className="w-full border-b border-line bg-transparent pb-2 text-3xl font-semibold tracking-tight outline-none transition-colors hover:border-ink/40 focus:border-ink md:text-4xl"
        />
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
          <label className="flex items-center gap-3">
            <input
              type="range"
              min={3}
              max={60}
              value={seconds}
              onChange={(event) => { setSeconds(Number(event.target.value)); setState("idle"); }}
              className="accent-[var(--ink)]"
            />
            <span className="tabular-nums">{t.shows.seconds(seconds)}</span>
          </label>
          {toggle(t.shows.showWords, showWords, setShowWords)}
          {toggle(t.shows.showDates, showDates, setShowDates)}
          {toggle(t.shows.motion, motion, setMotion)}
        </div>
        {access && (
          <ShowAccess
            lang={lang}
            value={seeing}
            members={access.members}
            onChange={(value) => {
              setSeeing(value);
              setState("idle");
            }}
          />
        )}
      </header>

      <section aria-label={t.shows.meter.label} className="rounded-[24px] bg-card p-4 ring-1 ring-line sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-3xl font-semibold tracking-tight">{lengthText}</span>
            <span className="text-sm text-soft">
              {t.shows.slides(count)}
              {count > 0 && <span className="tabular-nums"> · {clock(total)}</span>}
            </span>
          </p>
          <div role="radiogroup" aria-label={t.shows.meter.target} className="inline-flex rounded-full bg-paper p-1 ring-1 ring-line">
            {TARGET_MINUTES.map((minutes) => (
              <button
                key={minutes}
                type="button"
                role="radio"
                aria-checked={target === minutes}
                onClick={() => {
                  setTarget(minutes);
                  setFillNote(null);
                }}
                className={`rounded-full px-3.5 py-1.5 text-sm font-medium ${target === minutes ? "bg-ink text-paper" : "text-soft hover:text-ink"}`}
              >
                {t.shows.length(minutes * 60)}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-raised" aria-hidden="true">
          <div className="h-full rounded-full bg-glow transition-[width] duration-300" style={{ width: `${Math.min(100, (count / need) * 100)}%` }} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="me-auto text-sm" aria-live="polite">
            {status}
          </p>
          {aiOn && count < need && (
            <button type="button" disabled={filling} onClick={() => void fill()} title={t.shows.ai.fillHelp} className="btn-primary rounded-full px-4 py-1.5 text-sm font-medium disabled:opacity-50">
              {filling ? t.shows.ai.filling : t.shows.ai.fillWith}
            </button>
          )}
        </div>
        {fillNote && (
          <p className="mt-2 text-sm text-soft" aria-live="polite">
            {fillNote}
          </p>
        )}
        {fillError && <p className="mt-2 text-sm text-red-600">{t.common.error}</p>}
      </section>

      <div className="flex rounded-full bg-paper p-1 ring-1 ring-line lg:hidden">
        {(["show", "add"] as const).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={pane === key}
            onClick={() => setPane(key)}
            className={`flex-1 rounded-full px-3 py-2 text-sm font-medium ${pane === key ? "bg-ink text-paper" : "text-soft"}`}
          >
            {key === "show" ? `${t.shows.chosen} · ${count}` : t.shows.add}
          </button>
        ))}
      </div>

      <div className="grid gap-8 lg:grid-cols-2 lg:items-start">
        <section className={pane === "show" ? "" : "hidden lg:block"}>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="me-auto text-xl font-semibold tracking-tight">{t.shows.chosen}</h2>
            {count > 1 && (
              <>
                <button type="button" onClick={() => reorder("time")} className={quiet}>
                  {t.shows.byTime}
                </button>
                <button type="button" onClick={() => reorder("shuffle")} className={quiet}>
                  {t.shows.shuffle}
                </button>
              </>
            )}
            {aiOn && (
              <button type="button" disabled={asking} onClick={() => void ask()} className="rounded-full bg-glow-soft px-4 py-1.5 text-sm font-medium ring-1 ring-glow/40 hover:ring-glow disabled:opacity-50">
                {asking ? t.shows.ai.thinking : t.shows.ai.title}
              </button>
            )}
          </div>
          {askError && <p className="mb-3 text-sm text-red-600">{t.common.error}</p>}
          {ideas && (
            <div className="mb-4 space-y-3 rounded-[20px] bg-glow-soft/60 p-4 ring-1 ring-glow/30">
              <div className="flex items-start gap-3">
                <p className="me-auto text-sm text-soft">{t.shows.ai.help}</p>
                <button type="button" onClick={() => setIdeas(null)} aria-label={t.shows.close} className="rounded-full px-2 text-lg leading-none text-soft hover:text-ink">
                  ×
                </button>
              </div>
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
                    className={quiet}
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
                    className={quiet}
                  >
                    {t.shows.ai.order}
                  </button>
                )}
                {ideas.add.some((item) => !position.has(item.id)) && (
                  <button type="button" onClick={() => addIdeas(ideas.add.map((item) => item.id))} className={quiet}>
                    {t.shows.ai.addAll(ideas.add.filter((item) => !position.has(item.id)).length)}
                  </button>
                )}
              </div>
              {ideas.add.length === 0 ? (
                <p className="text-sm text-soft">{t.shows.ai.none}</p>
              ) : (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {ideas.add.map((item) => {
                    const card = byId.get(item.id);
                    if (!card) return null;
                    const added = position.has(item.id);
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
          {count === 0 ? (
            <p className="rounded-[20px] bg-card p-6 text-soft ring-1 ring-line">{t.shows.chosenEmpty}</p>
          ) : (
            <ol className="space-y-1.5">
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
                    className={`flex items-center gap-2.5 rounded-[16px] bg-card p-2 ring-1 ring-line ${dragging === index ? "opacity-60" : ""}`}
                  >
                    <div className="print relative h-14 w-14 shrink-0 cursor-grab">
                      {card.thumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={card.thumb} alt="" loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-glow-soft text-glow">
                          <QuoteIcon size={18} />
                        </div>
                      )}
                      <span className="absolute start-0.5 top-0.5 rounded-full bg-black/60 px-1.5 text-[10px] font-semibold leading-4 tabular-nums text-white" aria-hidden="true">
                        {index + 1}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      {card.date && <p className="text-[11px] text-faint">{card.date}</p>}
                      <textarea
                        dir={slide.caption || !/[֐-׿]/.test(card.text) ? "auto" : "rtl"}
                        value={slide.caption}
                        onChange={(event) => {
                          const value = event.target.value;
                          setSlides((list) => list.map((item, n) => (n === index ? { ...item, caption: value } : item)));
                          setState("idle");
                        }}
                        placeholder={[card.title, card.text].filter(Boolean).join(" · ") || t.shows.captionPlaceholder}
                        rows={1}
                        maxLength={2000}
                        title={t.shows.captionHelp}
                        className="field mt-0.5 max-h-9 resize-none overflow-hidden px-2.5 py-1.5 text-sm leading-snug [field-sizing:content] focus:max-h-40 focus:overflow-auto"
                      />
                    </div>
                    <div className="flex shrink-0 items-center text-soft">
                      <button type="button" onClick={() => move(index, index - 1)} disabled={index === 0} aria-label={t.shows.moveUp} className="rounded-full px-1.5 py-1.5 hover:bg-raised disabled:opacity-30">
                        ↑
                      </button>
                      <button type="button" onClick={() => move(index, index + 1)} disabled={index === count - 1} aria-label={t.shows.moveDown} className="rounded-full px-1.5 py-1.5 hover:bg-raised disabled:opacity-30">
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => { setSlides((list) => list.filter((_, n) => n !== index)); setState("idle"); }}
                        aria-label={t.shows.remove}
                        className="rounded-full px-1.5 py-1.5 hover:bg-raised hover:text-red-600"
                      >
                        ×
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          {count > 0 && <p className="mt-2 text-xs text-faint">{t.shows.captionHelp}</p>}
          {count > 0 && (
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

        <section
          className={`${pane === "add" ? "" : "hidden lg:block"} lg:sticky lg:top-20 lg:max-h-[calc(100dvh-11rem)] lg:overflow-y-auto lg:overscroll-contain lg:pe-1`}
        >
          <div className="mb-2 flex flex-wrap items-center gap-2 bg-paper lg:sticky lg:top-0 lg:z-10 lg:pb-2">
            <h2 className="me-auto text-xl font-semibold tracking-tight">{t.shows.add}</h2>
            <select value={year} onChange={(event) => setYear(event.target.value)} className="field py-1.5 text-sm" style={{ width: "auto" }}>
              <option value="">{t.shows.filterYear}</option>
              {years.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
            {people.length > 0 && (
              <select value={person} onChange={(event) => setPerson(event.target.value)} className="field py-1.5 text-sm" style={{ width: "auto" }}>
                <option value="">{t.shows.filterPerson}</option>
                {people.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          <p className="mb-3 text-xs text-faint">{t.shows.addHelp}</p>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-5">
            {shown.map((candidate) => {
              const at = position.get(candidate.id);
              return (
                <li key={candidate.id}>
                  <button
                    type="button"
                    aria-pressed={at !== undefined}
                    onClick={() => toggleSlide(candidate.id)}
                    className={`print relative block aspect-square w-full ${at !== undefined ? "ring-4 ring-ink" : ""}`}
                  >
                    {candidate.thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={candidate.thumb} alt={candidate.text.slice(0, 80)} loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      <span dir="auto" className="flex h-full w-full items-center justify-center bg-glow-soft p-2 text-center text-xs leading-tight">
                        {candidate.title || candidate.text.slice(0, 60)}
                      </span>
                    )}
                    {at !== undefined && (
                      <span className="absolute end-1.5 top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-ink px-1.5 text-xs font-semibold tabular-nums text-paper">
                        {at}
                      </span>
                    )}
                  </button>
                  {candidate.date && <p className="mt-1 truncate text-[11px] text-faint">{candidate.date}</p>}
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <div className="safe-bottom sticky bottom-24 z-20 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[20px] bg-paper/95 p-3 shadow-[var(--shadow-lift)] ring-1 ring-line backdrop-blur md:bottom-4">
        <button type="button" disabled={pending} onClick={() => save()} className="btn-primary rounded-full px-6 py-2.5 font-medium disabled:opacity-50">
          {t.shows.save}
        </button>
        <button
          type="button"
          disabled={pending || count === 0}
          onClick={() => save(() => router.push(`/shows/${show.id}/play`))}
          className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 font-medium ring-1 ring-line hover:ring-ink/40 disabled:opacity-40"
        >
          <PlayIcon size={14} />
          {t.shows.play}
        </button>
        <button
          type="button"
          disabled={pending || count === 0}
          onClick={() => save(() => router.push(`/shows/${show.id}/video`))}
          className="hidden rounded-full px-5 py-2.5 font-medium ring-1 ring-line hover:ring-ink/40 disabled:opacity-40 sm:inline-block"
        >
          {t.shows.video}
        </button>
        {state === "saved" && <span className="text-sm text-soft">{t.shows.saved}</span>}
        {state === "error" && <span className="text-sm text-red-600">{t.common.error}</span>}
        <span className="ms-auto flex items-center gap-4 text-sm">
          <span className="font-medium">
            {t.shows.slides(count)} · {lengthText}
          </span>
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
