"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useDraft } from "@/lib/use-draft";
import { useGrow } from "@/lib/use-grow";
import { pasteParagraphs } from "@/lib/paste-text";
import { updateMemory } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { DateField, type DateState } from "./DateField";
import { PeoplePicker, type Option } from "./PeoplePicker";
import { PlaceField, type PlaceValue } from "./PlaceField";
import type { Spot } from "@/lib/geo-shape";

export type EditableMemory = {
  id: string;
  kind: "photo" | "video" | "story" | "audio" | "chat";
  title: string | null;
  text: string;
  date: DateState;
  personIds: string[];
  placeId: string | null;
  /** The exact place: venue, address and its page on Google Maps. */
  spot?: Spot | null;
  videoUrl: string | null;
  /** A video kept here has no link to change. */
  videoPath?: string | null;
  tags: string[];
  /** A recording only: the remembered person's own voice, or someone telling about them. */
  ownVoice?: boolean;
};

export function MemoryEditor({
  memory,
  people: initialPeople,
  places: initialPlaces,
  lang,
  name = "",
  translated = null,
}: {
  memory: EditableMemory;
  people: Option[];
  places: Option[];
  lang: Lang;
  /** The remembered person's name (for "whose voice is it?"). */
  name?: string;
  /**
   * The words in the reader's language, when they were written in another one (lib/translate.ts):
   * the form opens in them, the original a tap away. Changed, they become the words (and the other
   * languages are translated from them again); left as they were, the original stays.
   */
  translated?: { title: string | null; text: string | null; from: string } | null;
}) {
  // Texts are picked here, in the browser: some are functions, which a server page can't pass.
  const t = MESSAGES[lang];
  const router = useRouter();
  const mine = { title: translated?.title ?? memory.title ?? "", text: translated?.text ?? memory.text };
  const original = { title: memory.title ?? "", text: memory.text };
  const [showing, setShowing] = useState<"mine" | "original">(translated ? "mine" : "original");
  // Changes kept on this device until saved (lib/use-draft.ts), apart for the reader's language.
  const draft = translated ? `:${lang}` : "";
  const [title, setTitle, clearTitle] = useDraft(`edit:${memory.id}:title${draft}`, showing === "mine" ? mine.title : original.title);
  const [text, setText, clearText] = useDraft(`edit:${memory.id}:text${draft}`, showing === "mine" ? mine.text : original.text);
  const grow = useGrow(text);
  const show = (which: "mine" | "original") => {
    const from = which === "mine" ? mine : original;
    setShowing(which);
    setTitle(from.title);
    setText(from.text);
  };
  // What is sent: the words as written here, or the original when the translation was left as it was.
  const kept = (value: string, shown: string, before: string) => (translated && showing === "mine" && value === shown ? before : value);
  const languageName = (code: string) => t.translate.langNames[code] ?? code;
  const [date, setDate] = useState<DateState>(memory.date);
  const [personIds, setPersonIds] = useState(memory.personIds);
  // Where: the album place and its exact spot, in the same box as everywhere else.
  const [where, setWhere] = useState<PlaceValue>({ placeId: memory.placeId, placeName: null, spot: memory.spot ?? null });
  const [videoUrl, setVideoUrl] = useState(memory.videoUrl ?? "");
  const [tags, setTags] = useState(memory.tags.join(", "));
  const [ownVoice, setOwnVoice] = useState(memory.ownVoice ?? false);
  const [people, setPeople] = useState(initialPeople);
  const places = initialPlaces;
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        start(async () => {
          const result = await updateMemory({
            id: memory.id,
            title: kept(title, mine.title, original.title) || null,
            text: kept(text, mine.text, original.text),
            date: date.precision === "none" ? null : date.value,
            approx: date.approx,
            personIds,
            // Who was there when the form opened: names added meanwhile (by the site, by someone else) stay.
            peopleBefore: memory.personIds,
            placeId: where.placeId,
            placeName: where.placeName,
            spot: where.spot,
            videoUrl: memory.kind === "video" && !memory.videoPath ? videoUrl : null,
            ...(memory.kind === "audio" ? { ownVoice } : {}),
            tags: tags
              .split(/[,،]/)
              .map((tag) => tag.trim())
              .filter(Boolean),
          });
          if (result.ok) {
            clearTitle();
            clearText();
            router.push(`/m/${memory.id}`);
            router.refresh();
          } else setError(result.error === "video" ? t.add.videoBad : t.common.error);
        });
      }}
      className="space-y-7"
    >
      {memory.kind === "audio" && (
        <fieldset>
          <legend className="mb-2 text-sm text-soft">{t.rec.whose}</legend>
          <div className="flex flex-wrap gap-2">
            {([true, false] as const).map((own) => (
              <button
                key={String(own)}
                type="button"
                aria-pressed={ownVoice === own}
                onClick={() => setOwnVoice(own)}
                className={`rounded-full px-4 py-2 text-[15px] font-medium ring-1 transition ${
                  ownVoice === own ? (own ? "bg-glow text-glow-ink ring-glow" : "bg-ink text-paper ring-ink") : "bg-card ring-line hover:ring-ink/30"
                }`}
              >
                <bdi>{own ? t.rec.own(name) : t.rec.told(name)}</bdi>
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {/* A photo has words, not a title; one that came with a title (from where it was brought in) can put it right or empty it. */}
      {(memory.kind !== "photo" || !!memory.title) && (
        <label className="block">
          <span className="mb-1.5 block text-sm text-soft">{t.edit.titleLabel}</span>
          <input dir="auto" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} className="field words text-lg" />
        </label>
      )}
      <label className="block">
        <span className="mb-1.5 block text-sm text-soft">{t.edit.words}</span>
        <textarea dir="auto"
          ref={grow}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onPaste={pasteParagraphs}
          rows={memory.kind === "story" ? 12 : 4}
          maxLength={20000}
          className="field words resize-none text-lg leading-relaxed"
        />
        {translated && (
          <span className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-soft">
            <span>{showing === "mine" ? t.edit.translatedNote(languageName(translated.from), languageName(lang)) : t.edit.originalNote(languageName(translated.from))}</span>
            <button type="button" onClick={() => show(showing === "mine" ? "original" : "mine")} className="font-medium text-ink underline underline-offset-4">
              {showing === "mine" ? t.edit.showOriginal(languageName(translated.from)) : t.edit.showMine(languageName(lang))}
            </button>
          </span>
        )}
      </label>
      {memory.kind === "video" && !memory.videoPath && (
        <label className="block">
          <span className="mb-1.5 block text-sm text-soft">{t.edit.video}</span>
          <input value={videoUrl} onChange={(event) => setVideoUrl(event.target.value)} dir="ltr" className="field" />
        </label>
      )}
      <fieldset>
        <legend className="mb-1.5 text-sm text-soft">{t.edit.date}</legend>
        <DateField
          state={date}
          onChange={setDate}
          labels={{ exact: t.edit.exact, month: t.edit.month, year: t.edit.year, around: t.edit.around, noDate: t.edit.noDate }}
        />
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 text-sm text-soft">{t.edit.people}</legend>
        <PeoplePicker
          all={people}
          selected={personIds}
          onChange={setPersonIds}
          onCreated={(person) => setPeople((list) => [...list, person])}
          labels={{ newPerson: t.edit.newPerson, add: t.edit.addPerson }}
        />
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 text-sm text-soft">{t.edit.place}</legend>
        <PlaceField lang={lang} places={places} value={where} onChange={setWhere} />
      </fieldset>
      <label className="block">
        <span className="mb-1.5 block text-sm text-soft">{t.edit.tags}</span>
        <input value={tags} onChange={(event) => setTags(event.target.value)} placeholder={t.edit.tagsHelp} className="field" />
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-3">
        <button type="submit" disabled={pending} className="btn-primary rounded-full px-6 py-2.5 font-medium disabled:opacity-50">
          {pending ? t.common.saving : t.common.save}
        </button>
        <button type="button" onClick={() => router.back()} className="rounded-full px-4 py-2.5 text-soft hover:text-ink">
          {t.common.cancel}
        </button>
      </div>
    </form>
  );
}
