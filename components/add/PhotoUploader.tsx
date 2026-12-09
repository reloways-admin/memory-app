"use client";

import { fingerprint } from "@/lib/import/phash-browser";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { aiSuggestPhotos, createPhotoMemories, dropUploads, prepareUploads, uploadMode } from "@/app/actions";
import { ShareWhere } from "@/components/ShareWhere";
import { formatDate, parseDate, type Lang } from "@/lib/dates";
import type { FaceAnswer, LookFace } from "@/lib/face-look";
import { LOOK_AT_ONCE } from "@/lib/faces";
import { MESSAGES } from "@/lib/i18n/messages";
import { eachAtMost, groupsOf } from "@/lib/in-groups";
import { DateField, type DateState } from "../DateField";
import { AskIcon, CameraIcon } from "../Icons";
import { PeoplePicker, type Option } from "../PeoplePicker";
import { NO_PLACE, PlaceField, type PlaceValue } from "../PlaceField";
import { bigAsker, blobToBase64, preparePhoto, uploadFile, type PreparedPhoto } from "./photo-files";
import { PhotoWho } from "./PhotoWho";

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
  /** Its place in the store, once it went up (it goes as soon as it is ready). */
  upload: { id: string | null; state: "sending" | "sent" | "failed" } | null;
  /** The faces the site found on it (lib/face-look.ts), and who they may be. */
  look: "waiting" | "looking" | "done" | "none";
  faces: LookFace[];
  /** People taken off this photo, and people added to it alone. */
  off: string[];
  added: string[];
  /** The answers to "Is this …?", by face. */
  answers: Record<string, "yes" | "no">;
};

type Slot = { id: string; full: string; thumb: string };
type LookAnswer = { ok: boolean; off?: boolean; photos: { id: string; faces: LookFace[] | null }[]; names: Record<string, string>; known: string[] };

const NONE: DateState = { precision: "none", value: "", approx: false };

/** How many photos one page holds: each waits in the browser, ready to go, until it is saved. */
const PHOTOS_AT_ONCE = 500;
/** Photos go up and become memories this many at a time (the server takes at most 50 a call). */
const SAVE_GROUP = 20;
/** How many photos go up side by side. */
const SIDE_BY_SIDE = 3;
/** How many looks for faces run side by side (each takes LOOK_AT_ONCE photos). */
const LOOKS_SIDE_BY_SIDE = 2;

let counter = 0;

export function PhotoUploader({
  lang,
  people: initialPeople,
  places: initialPlaces,
  aiOn,
  share = null,
  faces = false,
}: {
  lang: Lang;
  people: Option[];
  places: Option[];
  aiOn: boolean;
  /** While the place has the selection on: for everyone or personal (components/ShareWhere.tsx). */
  share?: { admin: boolean } | null;
  /** Whether the photos are looked at for faces as they go up (faces on, and a member who sees the whole place). */
  faces?: boolean;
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

  // Faces (lib/face-look.ts): the names of the people found, who the site can tell by face at all,
  // and the people chosen for all whose "not found in some photos" was answered with Keep.
  const [names, setNames] = useState<Record<string, string>>({});
  const [known, setKnown] = useState<string[]>([]);
  const [kept, setKept] = useState<string[]>([]);
  const [lookOn, setLookOn] = useState(faces);

  // Free the previews when the page closes.
  const previews = useRef<string[]>([]);
  useEffect(() => () => previews.current.forEach((url) => URL.revokeObjectURL(url)), []);

  // Photos waiting here are already up, but not saved: leaving asks first.
  useEffect(() => {
    if (items.length === 0 || saving) return;
    const ask = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [items.length, saving]);

  function update(key: string, change: Partial<Item> | ((item: Item) => Partial<Item>)) {
    setItems((list) => list.map((item) => (item.key === key ? { ...item, ...(typeof change === "function" ? change(item) : change) } : item)));
  }

  // Going up in the background, as soon as each photo is ready: then saving is quick, and the
  // site can look for faces at once. Kept apart from the page's state, which the work outlives.
  const photos = useRef(new Map<string, PreparedPhoto>());
  // The high-quality copies already up (m/<id>/best.jpg), by photo, with their size.
  const bests = useRef(new Map<string, { path: string; bytes: number }>());
  const sends = useRef(new Map<string, Promise<Slot>>());
  const removed = useRef(new Set<string>());
  const pool = useRef<Slot[]>([]);
  const slotsComing = useRef<Promise<void> | null>(null);
  const mode = useRef<Promise<"blob" | "local"> | null>(null);
  const sendQueue = useRef<string[]>([]);
  const activeSends = useRef(0);
  const lookQueue = useRef<{ key: string; id: string }[]>([]);
  const activeLooks = useRef(0);
  const looking = useRef(faces);

  async function takeSlot(): Promise<Slot> {
    while (!pool.current.length) {
      slotsComing.current ??= prepareUploads(SAVE_GROUP)
        .then((slots) => {
          pool.current.push(...slots);
        })
        .finally(() => {
          slotsComing.current = null;
        });
      await slotsComing.current;
      if (!pool.current.length) throw new Error("slots");
    }
    return pool.current.shift()!;
  }

  /** Sends one photo up (once, and again after a failure), then has it looked at for faces. */
  function send(key: string): Promise<Slot> {
    const had = sends.current.get(key);
    if (had) return had;
    const work = (async () => {
      const photo = photos.current.get(key);
      if (!photo) throw new Error("photo");
      const slot = await takeSlot();
      update(key, { upload: { id: slot.id, state: "sending" } });
      mode.current ??= uploadMode();
      const how = await mode.current;
      await uploadFile(slot.full, photo.full, how);
      await uploadFile(slot.thumb, photo.thumb, how);
      // The photo in high quality, for downloading (components/add/photo-files.ts); without it the photo is still whole.
      if (photo.best) {
        const path = `m/${slot.id}/best.jpg`;
        try {
          await uploadFile(path, photo.best, how);
          bests.current.set(key, { path, bytes: photo.best.size });
          // Up now, so let go of it: a phone holds only so many big pictures in memory.
          photo.best = null;
        } catch {
          bests.current.delete(key);
        }
      }
      if (removed.current.has(key)) return slot;
      update(key, { upload: { id: slot.id, state: "sent" } });
      if (looking.current) {
        update(key, { look: "waiting" });
        lookQueue.current.push({ key, id: slot.id });
        pumpLooks();
      }
      return slot;
    })();
    sends.current.set(key, work);
    work.catch(() => {
      sends.current.delete(key);
      update(key, (item) => ({ upload: { id: item.upload?.id ?? null, state: "failed" } }));
    });
    return work;
  }

  function pumpSends() {
    while (activeSends.current < SIDE_BY_SIDE && sendQueue.current.length) {
      const key = sendQueue.current.shift()!;
      if (removed.current.has(key)) continue;
      activeSends.current++;
      send(key)
        .catch(() => undefined)
        .finally(() => {
          activeSends.current--;
          pumpSends();
        });
    }
  }

  function pumpLooks() {
    while (activeLooks.current < LOOKS_SIDE_BY_SIDE && lookQueue.current.length) {
      const batch = lookQueue.current.splice(0, LOOK_AT_ONCE).filter((entry) => !removed.current.has(entry.key));
      if (!batch.length) continue;
      activeLooks.current++;
      void lookAt(batch).finally(() => {
        activeLooks.current--;
        pumpLooks();
      });
    }
  }

  /** Who is in some photos that just went up, as far as the site can tell by their faces. */
  async function lookAt(batch: { key: string; id: string }[]) {
    const keys = new Set(batch.map((entry) => entry.key));
    const mark = (look: Item["look"]) => setItems((list) => list.map((item) => (keys.has(item.key) ? { ...item, look } : item)));
    mark("looking");
    try {
      const response = await fetch("/api/faces/look", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids: batch.map((entry) => entry.id) }) });
      const answer = (await response.json()) as LookAnswer;
      if (!response.ok || !answer.ok) throw new Error("look");
      if (answer.off) {
        looking.current = false;
        setLookOn(false);
        mark("none");
        return;
      }
      setNames((had) => ({ ...had, ...answer.names }));
      setKnown((had) => [...new Set([...had, ...answer.known])]);
      const found = new Map(answer.photos.map((photo) => [photo.id, photo.faces]));
      setItems((list) =>
        list.map((item) => {
          const entry = batch.find((one) => one.key === item.key);
          if (!entry) return item;
          const faces = found.get(entry.id);
          return { ...item, look: faces ? "done" : "none", faces: faces ?? [] };
        }),
      );
    } catch {
      mark("none");
    }
  }

  /** A photo off the page before it was saved: what went up goes. */
  function removeItem(key: string) {
    removed.current.add(key);
    setItems((list) => list.filter((other) => other.key !== key));
    photos.current.delete(key);
    sends.current
      .get(key)
      ?.then((slot) => dropUploads([slot.id]))
      .catch(() => undefined);
  }

  /** Who is in a photo: the people chosen for all, those the site is sure of by face or was told yes, and those added here; less those taken off. */
  function whoOf(item: Item): { who: string[]; byFace: Set<string> } {
    const face = new Set<string>();
    for (const found of item.faces) {
      if (found.sure) face.add(found.sure);
      else if (found.ask && item.answers[found.id] === "yes") face.add(found.ask);
    }
    const who = [...new Set([...personIds, ...face, ...item.added])].filter((id) => !item.off.includes(id));
    return { who, byFace: new Set([...face].filter((id) => who.includes(id))) };
  }

  /** What to say about each face once the photo is saved (lib/face-look.ts: keepWaiting). */
  function answersOf(item: Item): FaceAnswer[] {
    const out: FaceAnswer[] = [];
    for (const found of item.faces) {
      const personId = found.sure ?? found.ask;
      if (!personId) continue;
      const said = found.sure ? "sure" : item.answers[found.id];
      if (!said) continue;
      const how = item.off.includes(personId) ? "no" : said;
      out.push({ id: found.id, personId, how, addedWho: !personIds.includes(personId) && !item.added.includes(personId) });
    }
    return out;
  }

  // The people to choose from, with anyone the site found who isn't in the list yet.
  const options = useMemo(() => {
    const have = new Set(people.map((person) => person.id));
    return [...people, ...Object.entries(names).filter(([id]) => !have.has(id)).map(([id, name]) => ({ id, name }))];
  }, [people, names]);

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
        upload: null,
        look: "none",
        faces: [],
        off: [],
        added: [],
        answers: {},
      };
    });
    setItems((list) => [...list, ...fresh]);
    // An unusually big high-quality copy is kept only if the person says so, asked once for these photos.
    const keepBig = bigAsker(t.add.bestBig);
    // One at a time: a phone holds only so many full-size photos in memory.
    for (let i = 0; i < fresh.length; i++) {
      try {
        const photo = await preparePhoto(images[i]);
        keepBig(photo);
        const camera = photo.takenAt ? parseDate(photo.takenAt.slice(0, 10)) : null;
        // From now on the small copy is shown: hundreds of full-size originals would fill a phone's memory.
        const small = URL.createObjectURL(photo.thumb);
        previews.current.push(small);
        photos.current.set(fresh[i].key, photo);
        sendQueue.current.push(fresh[i].key);
        pumpSends();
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
  const sentCount = ready.filter((item) => item.upload?.state === "sent").length;
  const lookedCount = ready.filter((item) => item.upload?.state === "sent" && (item.look === "done" || item.look === "none")).length;
  // People chosen for all whom the site knows by face, but doesn't find on some photos that have faces.
  const notSeen = lookOn
    ? personIds
        .filter((id) => known.includes(id) && !kept.includes(id))
        .map((id) => ({
          id,
          keys: ready.filter((item) => item.look === "done" && item.faces.length > 0 && !item.off.includes(id) && !item.faces.some((found) => found.sure === id || found.ask === id)).map((item) => item.key),
        }))
        .filter((note) => note.keys.length > 0)
    : [];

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
      // A group at a time: its photos go up (most went already), become memories and leave the
      // list. When something fails, what was saved stays saved, and the rest wait here for another try.
      for (const group of groupsOf(all, SAVE_GROUP)) {
        const entries = await eachAtMost(group, SIDE_BY_SIDE, async (item) => {
          const slot = await send(item.key);
          const photo = item.photo!;
          const best = bests.current.get(item.key);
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
            bestPath: best?.path ?? null,
            width: photo.width,
            height: photo.height,
            bytes: photo.full.size + photo.thumb.size + (best?.bytes ?? 0),
            takenAt: item.fromCamera ? photo.takenAt : null,
            lat: photo.lat,
            lng: photo.lng,
            text: item.text.trim(),
            tags: item.tags,
            aiNote: item.aiNote,
            phash,
            date: date?.value ?? null,
            approx: date?.approx ?? false,
            people: whoOf(item).who,
            faces: answersOf(item),
          };
        });
        const result = await createPhotoMemories({ items: entries, personIds, placeId: where.placeId, placeName: where.placeName, spot: where.spot, where: share ? shareTo : undefined });
        if (!result.ok) throw new Error("save");
        saved += group.length;
        dates.push(...entries.map((entry) => entry.date));
        const keys = new Set(group.map((item) => item.key));
        for (const key of keys) {
          photos.current.delete(key);
          sends.current.delete(key);
        }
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
                  all={options}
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

          {lookOn && ready.length > 0 && (
            <section className="rounded-2xl border border-line bg-card/70 p-5">
              <h2 className="font-medium">{t.add.whoTitle}</h2>
              <p className="mt-1 text-sm text-soft">{lookedCount < ready.length ? t.add.looking(lookedCount, ready.length) : t.add.lookedAll(ready.length)}</p>
              <p className="mt-1 text-sm text-soft">{t.add.lookHelp}</p>
              {notSeen.map((note) => (
                <div key={note.id} className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-glow-soft px-3 py-2">
                  <span className="min-w-0 flex-1 text-sm">{t.add.notSeen(options.find((person) => person.id === note.id)?.name ?? "…", note.keys.length)}</span>
                  <button
                    type="button"
                    onClick={() => setItems((list) => list.map((item) => (note.keys.includes(item.key) ? { ...item, off: [...item.off, note.id] } : item)))}
                    className="btn-primary rounded-full px-3.5 py-1.5 text-sm font-medium"
                  >
                    {t.add.takeOff}
                  </button>
                  <button type="button" onClick={() => setKept((list) => [...list, note.id])} className="rounded-full bg-card px-3.5 py-1.5 text-sm ring-1 ring-line hover:ring-ink/30">
                    {t.add.keep}
                  </button>
                </div>
              ))}
            </section>
          )}

          <ul className="grid gap-x-8 gap-y-10 md:grid-cols-2">
            {items.map((item) => {
              const fromCamera = item.fromCamera && item.date.precision === "day" ? formatDate(parseDate(item.date.value), lang) : null;
              const { who, byFace } = whoOf(item);
              const questions = item.faces
                .filter((found) => found.ask && !item.answers[found.id] && !byFace.has(found.ask) && !item.off.includes(found.ask))
                .map((found) => ({ faceId: found.id, personId: found.ask!, box: found.box }));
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
                    {item.status === "ready" && item.photo && (
                      <PhotoWho
                        lang={lang}
                        people={options}
                        who={who}
                        byFace={byFace}
                        questions={questions}
                        thumb={item.preview}
                        width={item.photo.width}
                        height={item.photo.height}
                        onRemove={(id) => update(item.key, (had) => ({ off: [...had.off.filter((other) => other !== id), id], added: had.added.filter((other) => other !== id) }))}
                        onAdd={(id) =>
                          update(item.key, (had) => ({ off: had.off.filter((other) => other !== id), added: personIds.includes(id) || had.added.includes(id) ? had.added : [...had.added, id] }))
                        }
                        onAnswer={(faceId, yes) =>
                          update(item.key, (had) => {
                            const personId = had.faces.find((found) => found.id === faceId)?.ask;
                            return { answers: { ...had.answers, [faceId]: yes ? "yes" : "no" }, off: yes && personId ? had.off.filter((other) => other !== personId) : had.off };
                          })
                        }
                        onCreated={(person) => setPeople((list) => [...list, person])}
                      />
                    )}
                    {item.upload?.state === "failed" && <p className="text-xs text-red-600">{t.add.sendFailed}</p>}
                    <button
                      type="button"
                      onClick={() => removeItem(item.key)}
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
            {!saving && sentCount < ready.length && <span className="text-sm text-soft tabular-nums">{t.add.sending(sentCount, ready.length)}</span>}
            {error && <span className="text-sm text-red-600">{error}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
