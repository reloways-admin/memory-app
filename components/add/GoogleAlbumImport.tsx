"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { aiSuggestGoogle, importGoogleItems, previewGoogleAlbum } from "@/app/actions";
import { formatDate, parseDate, type Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { DateField, type DateState } from "../DateField";
import { AskIcon } from "../Icons";
import { PeoplePicker, PlacePicker, type Option } from "../PeoplePicker";

type Item = {
  id: string;
  baseUrl: string;
  width: number;
  height: number;
  clock: string | null;
  date: DateState;
  fromGoogle: boolean;
  chosen: boolean;
  text: string;
  suggestedWords: string | null;
  suggestedYear: number | null;
  tags: string[];
  aiNote: string | null;
};

const NONE: DateState = { precision: "none", value: "", approx: false };

/**
 * A shared Google Photos album: paste its link, see its photos with their dates, write words
 * where you like, choose which come in. They are saved a few at a time, straight from Google.
 */
export function GoogleAlbumImport({
  lang,
  people: initialPeople,
  places: initialPlaces,
  aiOn,
}: {
  lang: Lang;
  people: Option[];
  places: Option[];
  aiOn: boolean;
}) {
  const t = MESSAGES[lang];
  const router = useRouter();
  const [link, setLink] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "ready">("idle");
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [people, setPeople] = useState(initialPeople);
  const [places, setPlaces] = useState(initialPlaces);
  const [personIds, setPersonIds] = useState<string[]>([]);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [saving, setSaving] = useState<{ done: number; all: number } | null>(null);
  const [ai, setAi] = useState<"idle" | "working" | "failed">("idle");

  const chosen = items.filter((item) => item.chosen);
  const dateLabels = { exact: t.edit.exact, month: t.edit.month, year: t.edit.year, around: t.edit.around, noDate: t.edit.noDate };

  function update(id: string, change: Partial<Item>) {
    setItems((list) => list.map((item) => (item.id === id ? { ...item, ...change } : item)));
  }

  async function load() {
    setError(null);
    setState("loading");
    const result = await previewGoogleAlbum(link.trim());
    if (!result.ok) {
      setError(result.error === "link" ? t.add.googleBadLink : result.error === "empty" ? t.add.googleEmpty : t.add.googleFailed);
      setState("idle");
      return;
    }
    setTitle(result.title);
    setItems(
      result.items.map((item) => ({
        id: item.id,
        baseUrl: item.baseUrl,
        width: item.width,
        height: item.height,
        clock: item.clock,
        date: item.date ? { precision: "day", value: item.date, approx: false } : NONE,
        fromGoogle: !!item.date,
        chosen: true,
        text: "",
        suggestedWords: null,
        suggestedYear: null,
        tags: [],
        aiNote: null,
      })),
    );
    setState("ready");
  }

  async function suggest() {
    setAi("working");
    try {
      const batch = chosen.slice(0, 32);
      for (let start = 0; start < batch.length; start += 8) {
        const slice = batch.slice(start, start + 8);
        const result = await aiSuggestGoogle(
          slice.map((item, index) => ({
            index: start + index,
            baseUrl: item.baseUrl,
            words: item.text,
            date: item.date.precision === "none" ? null : item.date.value,
          })),
          lang,
        );
        if (!result.ok) throw new Error(result.error);
        for (const suggestion of result.suggestions) {
          const item = batch[suggestion.index];
          if (!item) continue;
          update(item.id, {
            suggestedWords: item.text.trim() ? null : suggestion.words || null,
            suggestedYear: item.date.precision === "none" ? suggestion.estimatedYear : null,
            tags: suggestion.keywords,
            aiNote: suggestion.description || null,
          });
        }
      }
      setAi("idle");
    } catch {
      setAi("failed");
    }
  }

  async function save() {
    if (chosen.length === 0) return;
    setError(null);
    setSaving({ done: 0, all: chosen.length });
    let done = 0;
    let firstMonth: string | null = null;
    let sameMonth = true;
    for (let start = 0; start < chosen.length; start += 4) {
      const slice = chosen.slice(start, start + 4);
      const result = await importGoogleItems({
        items: slice.map((item) => ({
          baseUrl: item.baseUrl,
          width: item.width,
          height: item.height,
          clock: item.fromGoogle ? item.clock : null,
          text: item.text.trim(),
          tags: item.tags,
          aiNote: item.aiNote,
          date: item.date.precision === "none" ? null : item.date.value || null,
          approx: item.date.approx,
        })),
        personIds,
        placeId,
      });
      if (!result.ok) {
        setError(t.common.error);
        setSaving(null);
        return;
      }
      for (const item of slice) {
        const month = item.date.value.length >= 7 ? item.date.value.slice(0, 7) : "";
        if (firstMonth === null) firstMonth = month;
        else if (firstMonth !== month) sameMonth = false;
      }
      done += slice.length;
      setSaving({ done, all: chosen.length });
    }
    if (sameMonth && firstMonth) router.push(`/year/${Number(firstMonth.slice(0, 4))}/${Number(firstMonth.slice(5, 7))}`);
    else router.push("/");
    router.refresh();
  }

  return (
    <div className="space-y-8">
      <section className="rounded-[20px] bg-card p-5 ring-1 ring-line">
        <p className="text-sm text-soft">{t.add.googleIntro}</p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void load();
          }}
          className="mt-4 flex gap-2"
        >
          <input value={link} onChange={(event) => setLink(event.target.value)} placeholder={t.add.googleLink} dir="ltr" inputMode="url" className="field" />
          <button type="submit" disabled={state === "loading" || !link.trim()} className="btn-primary shrink-0 rounded-full px-5 font-medium disabled:opacity-50">
            {state === "loading" ? t.add.googleLoading : t.add.googleLoad}
          </button>
        </form>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        <p className="mt-3 text-xs text-faint">{t.add.googleVideos}</p>
      </section>

      {state === "ready" && (
        <>
          <section className="rounded-[20px] bg-card p-5 ring-1 ring-line">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold">{t.add.googleFound(items.length, title)}</h2>
              <div className="flex gap-3 text-sm text-soft">
                <button type="button" onClick={() => setItems((list) => list.map((item) => ({ ...item, chosen: true })))} className="hover:text-ink">
                  {t.add.selectAll}
                </button>
                <button type="button" onClick={() => setItems((list) => list.map((item) => ({ ...item, chosen: false })))} className="hover:text-ink">
                  {t.add.selectNone}
                </button>
              </div>
            </div>
            <div className="mt-5 grid gap-6 md:grid-cols-2">
              <div>
                <p className="mb-1.5 text-sm text-soft">{t.edit.people}</p>
                <PeoplePicker
                  all={people}
                  selected={personIds}
                  onChange={setPersonIds}
                  onCreated={(person) => setPeople((list) => [...list, person])}
                  labels={{ newPerson: t.edit.newPerson, add: t.edit.addPerson }}
                />
              </div>
              <div>
                <p className="mb-1.5 text-sm text-soft">{t.edit.place}</p>
                <PlacePicker
                  all={places}
                  value={placeId}
                  onChange={setPlaceId}
                  onCreated={(place) => setPlaces((list) => [...list, place])}
                  labels={{ noPlace: t.edit.noPlace, newPlace: t.edit.newPlace, add: t.edit.addPerson }}
                />
              </div>
            </div>
            {aiOn && chosen.length > 0 && (
              <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
                <button
                  type="button"
                  disabled={ai === "working" || !!saving}
                  onClick={suggest}
                  className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/40 disabled:opacity-60"
                >
                  <AskIcon size={16} className="text-glow" />
                  {ai === "working" ? t.add.aiThinking : t.add.aiSuggest}
                </button>
                <span className="max-w-xl text-xs text-soft">{ai === "failed" ? t.add.aiFailed : t.add.aiSuggestHelp}</span>
              </div>
            )}
          </section>

          <ul className="grid gap-x-8 gap-y-8 md:grid-cols-2">
            {items.map((item) => {
              const shown = item.fromGoogle && item.date.precision === "day" ? formatDate(parseDate(item.date.value), lang) : null;
              return (
                <li key={item.id} className={`flex gap-4 ${item.chosen ? "" : "opacity-45"}`}>
                  <label className="relative h-fit w-32 shrink-0 cursor-pointer sm:w-40">
                    <div className="print">
                      {/* Google's own small version of the photo, straight from Google. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`${item.baseUrl}=w400-h400`} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-square w-full object-cover" />
                    </div>
                    <input
                      type="checkbox"
                      checked={item.chosen}
                      onChange={(event) => update(item.id, { chosen: event.target.checked })}
                      className="absolute start-2 top-2 h-5 w-5 accent-[var(--ink)]"
                    />
                  </label>
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <textarea dir="auto"
                      value={item.text}
                      onChange={(event) => update(item.id, { text: event.target.value })}
                      placeholder={t.add.fewWords}
                      rows={3}
                      maxLength={4000}
                      disabled={!item.chosen}
                      className="field words leading-snug"
                    />
                    {item.suggestedWords && (
                      <button
                        type="button"
                        onClick={() => update(item.id, { text: item.suggestedWords!, suggestedWords: null })}
                        className="block w-full rounded-xl bg-glow-soft px-3 py-2 text-start text-sm"
                      >
                        <span className="block text-xs text-soft">{t.add.suggested}</span>
                        <span className="words">{item.suggestedWords}</span>
                      </button>
                    )}
                    {shown ? (
                      <p className="flex items-center gap-2 text-sm">
                        <span className="font-medium">{shown}</span>
                        <span className="text-xs text-faint">· Google</span>
                        <button type="button" onClick={() => update(item.id, { fromGoogle: false })} className="text-xs text-soft hover:underline">
                          {t.common.edit}
                        </button>
                      </p>
                    ) : (
                      <>
                        <DateField state={item.date} onChange={(date) => update(item.id, { date })} labels={dateLabels} compact />
                        {item.suggestedYear && (
                          <button
                            type="button"
                            onClick={() => update(item.id, { date: { precision: "year", value: String(item.suggestedYear), approx: true }, suggestedYear: null })}
                            className="rounded-full bg-glow-soft px-3 py-1 text-xs"
                          >
                            {t.add.suggested}: {t.edit.around} {item.suggestedYear}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="safe-bottom sticky bottom-24 z-20 flex flex-wrap items-center gap-3 rounded-[20px] bg-paper/95 p-3 shadow-[var(--shadow-lift)] ring-1 ring-line backdrop-blur md:bottom-4">
            <button
              type="button"
              onClick={save}
              disabled={!!saving || chosen.length === 0}
              className="btn-primary rounded-full px-6 py-2.5 font-medium disabled:opacity-50"
            >
              {saving ? t.add.progress(saving.done, saving.all) : t.add.save(chosen.length)}
            </button>
            {error && <span className="text-sm text-red-600">{error}</span>}
          </div>
        </>
      )}
    </div>
  );
}
