"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useDraft } from "@/lib/use-draft";
import { useGrow } from "@/lib/use-grow";
import { pasteParagraphs } from "@/lib/paste-text";
import { createStoryOrVideo } from "@/app/actions";
import { ShareWhere } from "@/components/ShareWhere";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { parseVideoUrl } from "@/lib/video";
import { DateField, type DateState } from "../DateField";
import { PeoplePicker, type Option } from "../PeoplePicker";
import { NO_PLACE, PlaceField, type PlaceValue } from "../PlaceField";

/** A story (words only), or a video that stays on YouTube, Vimeo or Drive and plays here. */
export function StoryForm({
  kind,
  lang,
  people: initialPeople,
  places: initialPlaces,
  share = null,
}: {
  kind: "story" | "video";
  lang: Lang;
  people: Option[];
  places: Option[];
  /** While the place has the selection on: for everyone or personal (components/ShareWhere.tsx). */
  share?: { admin: boolean } | null;
}) {
  const t = MESSAGES[lang];
  const router = useRouter();
  // Kept on this device while writing, until it is saved (lib/use-draft.ts).
  const [title, setTitle, clearTitle] = useDraft(`${kind}:title`, "");
  const [text, setText, clearText] = useDraft(`${kind}:text`, "");
  const grow = useGrow(text);
  const [videoUrl, setVideoUrl, clearVideo] = useDraft(`${kind}:video`, "");
  const [date, setDate] = useState<DateState>({ precision: "none", value: "", approx: false });
  const [personIds, setPersonIds] = useState<string[]>([]);
  // Where it was: an album place and, when chosen in the search, its exact spot (components/PlaceField.tsx).
  const [where, setWhere] = useState<PlaceValue>(NO_PLACE);
  const [people, setPeople] = useState(initialPeople);
  const places = initialPlaces;
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const video = kind === "video" ? parseVideoUrl(videoUrl) : null;
  // Words go to everyone by default; a video to the personal area, until chosen otherwise.
  const [shareTo, setShareTo] = useState<"all" | "personal">(kind === "story" ? "all" : "personal");

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        start(async () => {
          const result = await createStoryOrVideo({
            kind,
            title: title || null,
            text,
            videoUrl: kind === "video" ? videoUrl : null,
            date: date.precision === "none" ? null : date.value,
            approx: date.approx,
            personIds,
            placeId: where.placeId,
            placeName: where.placeName,
            spot: where.spot,
            where: share ? shareTo : undefined,
          });
          if (result.ok) {
            clearTitle();
            clearText();
            clearVideo();
            router.push(`/m/${result.id}`);
            router.refresh();
          } else setError(result.error === "video" ? t.add.videoBad : t.common.error);
        });
      }}
      className="space-y-7"
    >
      {kind === "video" && (
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1.5 block text-sm text-soft">{t.add.videoLink}</span>
            <input
              value={videoUrl}
              onChange={(event) => setVideoUrl(event.target.value)}
              placeholder="https://youtu.be/…"
              dir="ltr"
              inputMode="url"
              className="field"
            />
          </label>
          <p className="text-xs text-soft">{t.add.videoHelp}</p>
          {videoUrl.trim() && !video && <p className="text-sm text-red-600">{t.add.videoBad}</p>}
          {video && (
            <div className="print">
              <iframe
                src={video.embedUrl}
                title="video"
                className="aspect-video w-full"
                allow="encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
          )}
        </div>
      )}
      <label className="block">
        <span className="mb-1.5 block text-sm text-soft">{t.add.storyTitle}</span>
        <input dir="auto" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} className="field words text-lg" />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm text-soft">{t.edit.words}</span>
        <textarea dir="auto"
          ref={grow}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onPaste={pasteParagraphs}
          placeholder={kind === "story" ? t.add.storyText : t.add.fewWords}
          rows={kind === "story" ? 10 : 3}
          maxLength={20000}
          className="field words resize-none text-lg leading-relaxed"
        />
      </label>
      <fieldset>
        <legend className="mb-1.5 text-sm text-soft">{t.edit.date}</legend>
        <DateField
          state={date}
          onChange={setDate}
          labels={{ exact: t.edit.exact, month: t.edit.month, year: t.edit.year, around: t.edit.around, noDate: t.edit.noDate }}
        />
      </fieldset>
      <div className="grid gap-7 md:grid-cols-2">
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
      </div>
      {share && <ShareWhere lang={lang} value={shareTo} onChange={setShareTo} writing={kind === "story"} admin={share.admin} />}
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button
        type="submit"
        disabled={pending || (kind === "video" ? !video : !text.trim() && !title.trim())}
        className="btn-primary rounded-full px-6 py-2.5 font-medium disabled:opacity-50"
      >
        {pending ? t.common.saving : kind === "video" ? t.add.saveVideo : t.add.saveStory}
      </button>
    </form>
  );
}
