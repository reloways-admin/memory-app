"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { fixFace, putBackOnPhoto } from "@/app/face-actions";
import type { Lang } from "@/lib/dates";
import type { FaceBox } from "@/lib/faces";
import { MESSAGES } from "@/lib/i18n/messages";
import { PeoplePicker, type Option } from "../PeoplePicker";

type Photo = { memoryId: string; src: string; faces: { id: string; box: FaceBox; personId: string | null }[]; options: string[] };

/**
 * "Who's in the photo?" (app/who): the photos whose names and faces don't match yet, one at a time,
 * one face at a time: "Who is this?", the people named on the photo first. Once every face there is
 * named, those named on it without a face leave it (lib/face-fix.ts: followFaces), a tap from coming
 * back; each answer also teaches the site the face.
 */
export function WhoQuestions({ lang, people: first, photos: firstPhotos }: { lang: Lang; people: Option[]; photos: Photo[] }) {
  const f = MESSAGES[lang].faces;
  const router = useRouter();
  const [people, setPeople] = useState(first);
  const [photos, setPhotos] = useState(firstPhotos);
  const [at, setAt] = useState(0);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [other, setOther] = useState(false);
  const [gone, setGone] = useState<{ memoryId: string; ids: string[] } | null>(null);
  const [pending, start] = useTransition();
  const photo = photos[at];
  const nameOf = (id: string) => people.find((one) => one.id === id)?.name ?? "…";
  const list = (ids: string[]) => new Intl.ListFormat(lang, { type: "conjunction" }).format(ids.map(nameOf));

  if (!photo) return <p className="mt-6 max-w-prose text-soft">{f.whoNone}</p>;
  const open = photo.faces.filter((face) => !face.personId && !skipped.includes(face.id));
  const face = open[0] ?? null;
  const used = new Set(photo.faces.flatMap((one) => (one.personId ? [one.personId] : [])));
  const choices = photo.options.filter((id) => !used.has(id));

  const next = () => {
    setAt(at + 1 < photos.length ? at + 1 : photos.length);
    setSkipped([]);
    setOther(false);
    setGone(null);
  };

  const answer = (personId: string) =>
    start(async () => {
      if (!face) return;
      const result = await fixFace(face.id, personId);
      if (!result.ok) return;
      setPhotos((all) => all.map((one, index) => (index === at ? { ...one, faces: one.faces.map((item) => (item.id === face.id ? { ...item, personId } : item)) } : one)));
      setOther(false);
      if (result.gone?.length) setGone({ memoryId: photo.memoryId, ids: result.gone });
      router.refresh();
    });

  return (
    <section className="mt-6">
      <p className="text-sm text-soft">{f.whoOf(at + 1, photos.length)}</p>
      <div className="mt-2 md:mt-3 md:grid md:grid-cols-[minmax(0,1fr)_320px] md:items-start md:gap-6">
        <div className="flex justify-center overflow-hidden rounded-[18px] bg-print">
          <div className="relative w-fit">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.src} alt="" className="block h-auto max-h-[42vh] w-auto max-w-full md:max-h-[62vh]" />
            {photo.faces.map((one) => (
              <span
                key={one.id}
                aria-hidden="true"
                className={`absolute rounded-md ${one.id === face?.id ? "ring-[3px] ring-glow" : one.personId ? "ring-1 ring-white/80" : "ring-1 ring-white/40"}`}
                style={{ left: `${one.box.x * 100}%`, top: `${one.box.y * 100}%`, width: `${one.box.w * 100}%`, height: `${one.box.h * 100}%` }}
              >
                {one.personId && (
                  <span className="absolute -top-6 start-0 whitespace-nowrap rounded-full bg-ink/75 px-2 py-0.5 text-[11px] text-paper">{nameOf(one.personId)}</span>
                )}
              </span>
            ))}
          </div>
        </div>
        <div className="mt-4 md:mt-0">
          {gone && gone.memoryId === photo.memoryId && (
            <p role="status" className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[14px] bg-glow-soft px-4 py-3 text-sm font-medium">
              {f.followGone(list(gone.ids), gone.ids.length)}
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    if ((await putBackOnPhoto(gone.memoryId, gone.ids)).ok) {
                      setGone(null);
                      router.refresh();
                    }
                  })
                }
                className="underline underline-offset-2 disabled:opacity-50"
              >
                {f.undo}
              </button>
            </p>
          )}
          {face ? (
            <div className="rounded-[18px] bg-card p-4 ring-1 ring-line">
              <p className="text-lg font-semibold">{f.whoAsk}</p>
              <p className="mt-1 text-sm text-soft">{f.whoAskHelp}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {choices.map((id) => (
                  <button key={id} type="button" disabled={pending} onClick={() => answer(id)} className="btn-primary rounded-full px-4 py-2 text-sm font-medium disabled:opacity-50">
                    {nameOf(id)}
                  </button>
                ))}
                <button type="button" onClick={() => setOther(!other)} className="rounded-full bg-card px-4 py-2 text-sm ring-1 ring-line hover:ring-ink/30">
                  {f.whoSomeoneElse}
                </button>
                <button type="button" onClick={() => setSkipped([...skipped, face.id])} className="rounded-full px-4 py-2 text-sm text-soft hover:text-ink">
                  {f.whoDontKnow}
                </button>
              </div>
              {other && (
                <div className="mt-3">
                  <PeoplePicker
                    all={people.filter((one) => !used.has(one.id))}
                    selected={[]}
                    onChange={(ids) => ids[0] && answer(ids[0])}
                    onCreated={(created) => setPeople((all) => [...all, created])}
                    labels={{ newPerson: MESSAGES[lang].edit.newPerson, add: MESSAGES[lang].edit.addPerson }}
                  />
                </div>
              )}
            </div>
          ) : (
            <p className="rounded-[18px] bg-card p-4 text-sm ring-1 ring-line">{f.whoDone}</p>
          )}
          <button type="button" onClick={next} className="mt-3 rounded-full bg-card px-5 py-2.5 text-sm font-medium ring-1 ring-line hover:ring-ink/30">
            {face ? f.whoSkipPhoto : f.whoNextPhoto}
          </button>
        </div>
      </div>
    </section>
  );
}
