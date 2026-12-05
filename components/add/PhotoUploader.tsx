"use client";

import { fingerprint } from "@/lib/import/phash-browser";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { aiSuggestPhotos, createPhotoMemories, prepareUploads, uploadMode } from "@/app/actions";
import { ShareWhere } from "@/components/ShareWhere";
import { formatDate, parseDate, type Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { eachAtMost, groupsOf } from "@/lib/in-groups";
import { DateField, type DateState } from "../DateField";
import { AskIcon, CameraIcon } from "../Icons";
import { PeoplePicker, type Option } from "../PeoplePicker";
import { NO_PLACE, PlaceField, type PlaceValue } from "../PlaceField";
import { blobToBase64, preparePhoto, uploadFile, type PreparedPhoto } from "./photo-files";

type Item = {
  key: string;
  name: string;
  preview: string;
  status: "reading" | "ready" | "error";
  photo: PreparedPhoto | null;
  /** The date: from the camera, or set by hand. */
  date: DateState;
  fromCamera: boolean;
  text: string;
  /** The AI's suggestions, shown until taken or changed. */
  suggestedWords: string | null;
  suggestedYear: number | null;
  tags: string[];
  aiNote: string | null;
};

const NONE: DateState = { precision: "none", value: "", approx: false };

/** How many photos one page holds: each waits in the browser, ready to go, until it is saved. */
const PHOTOS_AT_ONCE = 500;
/** Photos go up and become memories this many at a time (the server takes at most 50 a call). */
const SAVE_GROUP = 20;
/** How many photos go up side by side. */
const SIDE_BY_SIDE = 3;

let counter = 0;

export function PhotoUploader({
  lang,
  people: initialPeople,
  places: initialPlaces,
  aiOn,
  share = null,
}: {
  lang: Lang;
  people: Option[];
  places: Option[];
  aiOn: boolean;
  /** While the place has the selection on: for everyone or personal (components/ShareWhere.tsx). */
  share?: { admin: boolean } | null;
}) {
  const t = MESSAGES[lang];
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [people, setPeople] = useState(initialPeople);
  const places = initialPlaces;
  const [personIds, setPersonIds] = useState<string[]>([]);
  // Where it was: an album place and, when chosen in the search, its exact spot (components/PlaceField.tsx).
  const [where, setWhere] = useState<PlaceValue>(NO_PLACE);
  const [sharedDate, setSharedDate] = useState<DateState>(NONE);
  const [saving, setSaving] = useState<{ done: number; all: number } | null>(null);
  const [ai, setAi] = useState<"idle" | "working" | "failed">("idle");
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  // Photos go to the personal area by default; for everyone when chosen (an admin's straight in).
  const [shareTo, setShareTo] = useState<"all" | "personal">("personal");

  // Free the previews when the page closes.
  const previews = useRef<string[]>([]);
  useEffect(() => () => previews.current.forEach((url) => URL.revokeObjectURL(url)), []);

  function update(key: string, change: Partial<Item>) {
    setItems((list) => list.map((item) => (item.key === key ? { ...item, ...change } : item)));
  }

  async function addFiles(files: FileList | File[]) {
    const chosen = Array.from(files).filter((file) => file.type.startsWith("image/") || /\.(heic|heif)$/i.test(file.name));
    const room = Math.max(0, PHOTOS_AT_ONCE - items.length);
    const images = chosen.slice(0, room);
    setError(chosen.length > room ? t.add.tooMany(PHOTOS_AT_ONCE) : null);
    const fresh: Item[] = images.map((file) => {
      const preview = URL.createObjectURL(file);
      previews.current.push(preview);
      return {
        key: `p${++counter}`,
        name: file.name,
        preview,
        status: "reading",
        photo: null,
        date: NONE,
        fromCamera: false,
        text: "",
        suggestedWords: null,
        suggestedYear: null,
        tags: [],
        aiNote: null,
      };
    });
    setItems((list) => [...list, ...fresh]);
    // One at a time: a phone holds only so many full-size photos in memory.
    for (let i = 0; i < fresh.length; i++) {
      try {
        const photo = await preparePhoto(images[i]);
        const camera = photo.takenAt ? parseDate(photo.takenAt.slice(0, 10)) : null;
        // From now on the small copy is shown: hundreds of full-size originals would fill a phone's memory.
        const small = URL.createObjectURL(photo.thumb);
        previews.current.push(small);
        update(fresh[i].key, {
          status: "ready",
          preview: small,
          photo,
          fromCamera: !!camera && camera.precision === "day",
          date: camera && camera.precision === "day" ? { precision: "day", value: photo.takenAt!.slice(0, 10), approx: false } : NONE,
        });
      } catch {
        update(fresh[i].key, { status: "error" });
      }
    }
  }

  const ready = items.filter((item) => item.status === "ready");
  const undated = ready.filter((item) => item.date.precision === "none" || !item.date.value);

  async function suggest() {
    setAi("working");
    try {
      const batch = ready.slice(0, 24);
      for (let start = 0; start < batch.length; start += 8) {
        const slice = batch.slice(start, start + 8);
        const photos = await Promise.all(
          slice.map(async (item, index) => ({
            index: start + index,
            jpegBase64: await blobToBase64(item.photo!.thumb),
            words: item.text,
            date: item.date.precision === "none" ? null : item.date.value || null,
          })),
        );
        const result = await aiSuggestPhotos(photos, lang);
        if (!result.ok) throw new Error(result.error);
        for (const suggestion of result.suggestions) {
          const item = batch[suggestion.index];
          if (!item) continue;
          update(item.key, {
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
    if (ready.length === 0) return;
    const all = ready;
    setError(null);
    setSaving({ done: 0, all: all.length });
    let saved = 0;
    let sent = 0;
    const dates: (string | null)[] = [];
    try {
      const mode = await uploadMode();
      // A group at a time: its photos go up, become memories and leave the list. When something
      // fails, what was saved stays saved, and the rest wait here for another try.
      for (const group of groupsOf(all, SAVE_GROUP)) {
        const slots = await prepareUploads(group.length);
        if (slots.length < group.length) throw new Error("slots");
        const entries = await eachAtMost(group, SIDE_BY_SIDE, async (item, i) => {
          const slot = slots[i];
          const photo = item.photo!;
          await uploadFile(slot.full, photo.full, mode);
          await uploadFile(slot.thumb, photo.thumb, mode);
          const phash = await fingerprint(photo.thumb);
          const own = item.date.precision !== "none" && item.date.value ? item.date : null;
          const fallback = sharedDate.precision !== "none" && sharedDate.value ? sharedDate : null;
          const date = own ?? fallback;
          sent++;
          setSaving({ done: sent, all: all.length });
          return {
            id: slot.id,
            fullPath: slot.full,
            thumbPath: slot.thumb,
            width: photo.width,
            height: photo.height,
            bytes: photo.full.size + photo.thumb.size,
            takenAt: item.fromCamera ? photo.takenAt : null,
            lat: photo.lat,
            lng: photo.lng,
            text: item.text.trim(),
            tags: item.tags,
            aiNote: item.aiNote,
            phash,
            date: date?.value ?? null,
            approx: date?.approx ?? false,
          };
        });
        const result = await createPhotoMemories({ items: entries, personIds, placeId: where.placeId, placeName: where.placeName, spot: where.spot, where: share ? shareTo : undefined });
        if (!result.ok) throw new Error("save");
        saved += group.length;
        dates.push(...entries.map((entry) => entry.date));
        const keys = new Set(group.map((item) => item.key));
        setItems((list) => list.filter((item) => !keys.has(item.key)));
      }
      // Off to where they now live: their month, if they share one.
      const first = dates[0];
      const months = new Set(dates.map((date) => (date && date.length >= 7 ? date.slice(0, 7) : "")));
      setItems([]);
      if (months.size === 1 && first && first.length >= 7) {
        router.push(`/year/${Number(first.slice(0, 4))}/${Number(first.slice(5, 7))}`);
      } else {
        router.push("/");
      }
      router.refresh();
    } catch {
      setError(saved > 0 ? t.add.partSaved(saved) : t.common.error);
      setSaving(null);
      if (saved > 0) router.refresh();
    }
  }

  const dateLabels = { exact: t.edit.exact, month: t.edit.month, year: t.edit.year, around: t.edit.around, noDate: t.edit.noDate };

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (event.dataTransfer.files.length) void addFiles(event.dataTransfer.files);
      }}
    >
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        onChange={(event) => {
          if (event.target.files?.length) void addFiles(event.target.files);
          event.target.value = "";
        }}
      />

      {items.length === 0 ? (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className={`flex w-full flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed px-6 py-16 text-center transition-colors ${
            dragging ? "border-glow bg-glow-soft" : "border-line bg-card/60 hover:border-glow"
          }`}
        >
          <span className="btn-primary flex h-16 w-16 items-center justify-center rounded-full">
            <CameraIcon size={30} />
          </span>
          <span className="font-display text-2xl">{t.add.choose}</span>
          <span className="max-w-sm text-sm text-soft">{t.add.dropHint}</span>
        </button>
      ) : (
        <div className="space-y-8">
          <section className="rounded-2xl border border-line bg-card/70 p-5">
            <h2 className="font-medium">{t.add.forAll}</h2>
            <p className="mb-4 text-sm text-soft">{t.add.forAllHelp}</p>
            <div className="grid gap-6 md:grid-cols-2">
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
              <div className="space-y-6">
                <div>
                  <p className="mb-1.5 text-sm text-soft">{t.edit.place}</p>
                  <PlaceField lang={lang} places={places} value={where} onChange={setWhere} />
                </div>
                {undated.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-sm text-soft">
                      {t.add.undatedPhotos(undated.length)}
                    </p>
                    <DateField state={sharedDate} onChange={setSharedDate} labels={dateLabels} compact />
                  </div>
                )}
              </div>
            </div>
            {aiOn && ready.length > 0 && (
              <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
                <button
                  type="button"
                  disabled={ai === "working" || !!saving}
                  onClick={suggest}
                  className="inline-flex items-center gap-2 rounded-full border border-glow px-4 py-2 text-sm text-ink hover:bg-glow-soft disabled:opacity-60"
                >
                  <AskIcon size={16} className="text-glow" />
                  {ai === "working" ? t.add.aiThinking : t.add.aiSuggest}
                </button>
                <span className="max-w-xl text-xs text-soft">{ai === "failed" ? t.add.aiFailed : t.add.aiSuggestHelp}</span>
              </div>
            )}
          </section>

          <ul className="grid gap-x-8 gap-y-10 md:grid-cols-2">
            {items.map((item) => {
              const fromCamera = item.fromCamera && item.date.precision === "day" ? formatDate(parseDate(item.date.value), lang) : null;
              return (
                <li key={item.key} className="flex gap-4">
                  <div className="print h-fit w-32 shrink-0 sm:w-40">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={item.preview} alt="" loading="lazy" decoding="async" className={`w-full object-cover ${item.status === "reading" ? "opacity-50" : ""}`} />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2.5">
                    {item.status === "error" ? (
                      <p className="text-sm text-red-600">{t.add.cantRead}</p>
                    ) : (
                      <>
                        <textarea dir="auto"
                          value={item.text}
                          onChange={(event) => update(item.key, { text: event.target.value })}
                          placeholder={t.add.fewWords}
                          rows={3}
                          maxLength={4000}
                          className="field words leading-snug"
                        />
                        {item.suggestedWords && (
                          <button
                            type="button"
                            onClick={() => update(item.key, { text: item.suggestedWords!, suggestedWords: null })}
                            className="block w-full rounded-lg bg-glow-soft px-3 py-2 text-start text-sm"
                          >
                            <span className="block text-xs text-soft">{t.add.suggested}</span>
                            <span className="words">{item.suggestedWords}</span>
                          </button>
                        )}
                        {fromCamera ? (
                          <p className="flex items-center gap-2 text-sm">
                            <span className="font-display">{fromCamera}</span>
                            <span className="text-xs text-faint">· {t.add.fromCamera}</span>
                            <button type="button" onClick={() => update(item.key, { fromCamera: false })} className="text-xs text-soft underline-offset-2 hover:underline">
                              {t.common.edit}
                            </button>
                          </p>
                        ) : (
                          <>
                            <DateField state={item.date} onChange={(date) => update(item.key, { date })} labels={dateLabels} compact />
                            {item.suggestedYear && (
                              <button
                                type="button"
                                onClick={() =>
                                  update(item.key, {
                                    date: { precision: "year", value: String(item.suggestedYear), approx: true },
                                    suggestedYear: null,
                                  })
                                }
                                className="rounded-full bg-glow-soft px-3 py-1 text-xs"
                              >
                                {t.add.suggested}: {t.edit.around} {item.suggestedYear}
                              </button>
                            )}
                          </>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setItems((list) => list.filter((other) => other.key !== item.key))}
                      className="text-xs text-faint hover:text-ink"
                    >
                      {t.add.remove}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="safe-bottom sticky bottom-20 z-20 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-paper/95 p-3 shadow-[var(--shadow-lift)] backdrop-blur md:bottom-4">
            {share && (
              <div className="w-full">
                <ShareWhere lang={lang} value={shareTo} onChange={setShareTo} admin={share.admin} />
              </div>
            )}
            <button
              type="button"
              onClick={save}
              disabled={!!saving || ready.length === 0 || items.some((item) => item.status === "reading")}
              className="btn-primary rounded-full px-6 py-2.5 font-medium disabled:opacity-50"
            >
              {saving ? t.add.progress(saving.done, saving.all) : t.add.save(ready.length)}
            </button>
            <button
              type="button"
              disabled={!!saving}
              onClick={() => input.current?.click()}
              className="rounded-full border border-line px-4 py-2.5 text-sm text-soft hover:text-ink"
            >
              {t.add.chooseMore}
            </button>
            {error && <span className="text-sm text-red-600">{error}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
