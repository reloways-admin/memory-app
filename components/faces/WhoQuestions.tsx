"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { confirmPhotoFaces } from "@/app/actions";
import { fixFace, ignoreFace, keepOnPhoto, putBackOnPhoto } from "@/app/face-actions";
import type { Lang } from "@/lib/dates";
import { faceCrop, type FaceBox } from "@/lib/faces";
import { MESSAGES } from "@/lib/i18n/messages";
import type { Option } from "../PeoplePicker";
import { NameMenu } from "./NameMenu";

type Photo = { memoryId: string; src: string; width: number; height: number; faces: { id: string; box: FaceBox; personId: string | null; auto: boolean; ignored?: boolean }[]; options: string[]; extras: string[] };

/**
 * "Who's in the photo?" (app/who): the photos whose names and faces don't match yet, one at a time,
 * one face at a time: "Who is this?", the people named on the photo first. Once every face there is
 * named, those named on it without a face leave it (lib/face-fix.ts: followFaces), a tap from coming
 * back; each answer also teaches the site the face. A photo whose faces are all named already (some
 * maybe by the site itself) asks once about the names without a face: right, take them off (which
 * also checks the site's names there), or keep them. A tap on any face opens its own sheet (from the
 * bottom on a phone): take its name off, or choose who it is, the photo's names first, then anyone; a
 * name already on another face here moves to this one (app/face-actions.ts: fixFace).
 */
export function WhoQuestions({ lang, people: first, photos: firstPhotos }: { lang: Lang; people: Option[]; photos: Photo[] }) {
  const f = MESSAGES[lang].faces;
  const router = useRouter();
  const [people, setPeople] = useState(first);
  const [photos, setPhotos] = useState(firstPhotos);
  const [at, setAt] = useState(0);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [gone, setGone] = useState<{ memoryId: string; ids: string[] } | null>(null);
  // A face tapped on the photo: asked about now, in any order, named already or not.
  const [chosen, setChosen] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const photo = photos[at];
  const nameOf = (id: string) => people.find((one) => one.id === id)?.name ?? "…";
  const list = (ids: string[]) => new Intl.ListFormat(lang, { type: "conjunction" }).format(ids.map(nameOf));

  if (!photo) return <p className="mt-6 max-w-prose text-soft">{f.whoNone}</p>;
  const open = photo.faces.filter((face) => !face.personId && !face.ignored && !skipped.includes(face.id));
  const face = (chosen ? photo.faces.find((one) => one.id === chosen) : null) ?? open[0] ?? null;
  const used = new Set(photo.faces.flatMap((one) => (one.personId ? [one.personId] : [])));
  // The photo's names first: those in "Who's in the photo" without a face, then those on other faces (they'd move here).
  const onOther = new Set(photo.faces.flatMap((one) => (one.personId && one.id !== face?.id ? [one.personId] : [])));
  const choices = [...new Set([...photo.options, ...onOther])].filter((id) => id !== face?.personId);
  // Every face answered (none skipped), and names without a face nobody kept: are they in it?
  const extras = !face && skipped.length === 0 ? photo.extras.filter((id) => !used.has(id)) : [];
  const update = (change: (one: Photo) => Photo) => setPhotos((all) => all.map((one, index) => (index === at ? change(one) : one)));

  const next = () => {
    setAt(at + 1 < photos.length ? at + 1 : photos.length);
    setSkipped([]);
    setGone(null);
    setChosen(null);
  };

  // A tap on a face opens its sheet (from the bottom on a phone).
  const pick = (id: string) => setChosen(id);

  const answer = (personId: string) =>
    start(async () => {
      if (!face) return;
      const result = face.personId === personId ? { ok: true, gone: [] as string[], moved: [] as string[] } : await fixFace(face.id, personId);
      if (!result.ok) return;
      setChosen(null);
      const left = result.gone ?? [];
      const moved = result.moved ?? [];
      update((one) => ({
        ...one,
        faces: one.faces.map((item) => (item.id === face.id ? { ...item, personId, auto: false, ignored: false } : moved.includes(item.id) ? { ...item, personId: null, auto: false } : item)),
        extras: one.extras.filter((id) => !left.includes(id)),
      }));
      if (left.length) setGone({ memoryId: photo.memoryId, ids: left });
      router.refresh();
    });

  // "Take the name off": the face waits for a name again (and isn't offered for them again), the sheet stays open on it.
  const unname = () =>
    start(async () => {
      if (!face?.personId) return;
      const result = await fixFace(face.id, null);
      if (!result.ok) return;
      update((one) => ({ ...one, faces: one.faces.map((item) => (item.id === face.id ? { ...item, personId: null, auto: false } : item)) }));
      router.refresh();
    });

  // "Don't know them, leave it": the face isn't asked about again (and stops holding the photo back).
  // It stays on the photo here, dotted, so a mistaken tap is undone right away ("Undo").
  const leave = (ignore: boolean) =>
    start(async () => {
      if (!face || face.personId) return;
      const result = await ignoreFace(face.id, ignore);
      if (!result.ok) return;
      const left = result.gone ?? [];
      update((one) => ({ ...one, faces: one.faces.map((item) => (item.id === face.id ? { ...item, ignored: ignore } : item)), extras: one.extras.filter((id) => !left.includes(id)) }));
      if (left.length) setGone({ memoryId: photo.memoryId, ids: left });
      if (ignore) setChosen(null);
      router.refresh();
    });

  const close = () => setChosen(null);

  const takeOff = () =>
    start(async () => {
      const result = await confirmPhotoFaces(photo.memoryId, extras);
      if (!result.ok) return;
      update((one) => ({ ...one, faces: one.faces.map((item) => ({ ...item, auto: false })), extras: [] }));
      if (result.gone.length) setGone({ memoryId: photo.memoryId, ids: result.gone });
      router.refresh();
    });

  const keep = () =>
    start(async () => {
      if (!(await keepOnPhoto(photo.memoryId, extras)).ok) return;
      update((one) => ({ ...one, extras: [] }));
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
              <button
                key={one.id}
                type="button"
                aria-pressed={one.id === face?.id}
                aria-label={one.personId ? nameOf(one.personId) : one.ignored ? f.ignoredLabel : f.whoAsk}
                onClick={() => pick(one.id)}
                className={`absolute rounded-md transition ${one.id === face?.id ? "ring-[3px] ring-glow" : one.personId ? "ring-2 ring-white/85" : one.ignored ? "border border-dotted border-white/60" : "ring-2 ring-white/60"} hover:ring-[3px] hover:ring-glow focus-visible:ring-[3px] focus-visible:ring-glow`}
                style={{ left: `${one.box.x * 100}%`, top: `${one.box.y * 100}%`, width: `${one.box.w * 100}%`, height: `${one.box.h * 100}%` }}
              >
                {one.personId ? (
                  <span className={`absolute -top-6 start-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] text-paper ${one.auto ? "bg-ink/55" : "bg-ink/75"}`}>{nameOf(one.personId)}</span>
                ) : (
                  one.ignored && <span className="absolute -top-6 start-0 whitespace-nowrap rounded-full bg-black/40 px-2 py-0.5 text-[11px] text-white/80">{f.ignoredLabel}</span>
                )}
              </button>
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
            <>
              {/* A face tapped: its own sheet, from the bottom on a phone, beside the photo on a computer. */}
              {chosen && <button type="button" aria-label={f.siteFoundClose} onClick={close} className="fixed inset-0 z-40 bg-ink/30 md:hidden" />}
              <div
                role={chosen ? "dialog" : undefined}
                aria-modal={chosen ? true : undefined}
                className={
                  chosen
                    ? "fixed inset-x-0 bottom-0 z-50 max-h-[78vh] overflow-y-auto rounded-t-[24px] bg-card p-4 pb-[calc(env(safe-area-inset-bottom,0px)+24px)] shadow-[0_-8px_30px_rgb(0_0_0/0.18)] md:static md:z-auto md:max-h-none md:rounded-[18px] md:pb-4 md:shadow-none md:ring-1 md:ring-line"
                    : "rounded-[18px] bg-card p-4 ring-1 ring-line"
                }
              >
                {chosen && <div aria-hidden="true" className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line md:hidden" />}
                <div className="flex items-center gap-3">
                  {(() => {
                    const crop = faceCrop(face.box, photo.width, photo.height);
                    return (
                      <span
                        aria-hidden="true"
                        className="h-14 w-14 shrink-0 rounded-xl bg-print bg-no-repeat ring-2 ring-glow"
                        style={{ backgroundImage: `url(${photo.src})`, backgroundSize: `${crop.size}%`, backgroundPosition: `${crop.x}% ${crop.y}%` }}
                      />
                    );
                  })()}
                  <div className="min-w-0 flex-1">
                    <p className="text-lg font-semibold">{face.personId ? nameOf(face.personId) : face.ignored ? f.ignoredLabel : f.whoAsk}</p>
                    <p className="text-sm text-soft">{face.personId ? f.sheetNamed : f.whoAskHelp}</p>
                  </div>
                  {chosen && (
                    <button type="button" onClick={close} aria-label={f.siteFoundClose} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-xl text-soft hover:bg-raised hover:text-ink">
                      ×
                    </button>
                  )}
                </div>
                {face.ignored && !face.personId && (
                  <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[14px] bg-raised px-4 py-3 text-sm text-soft">
                    {f.ignoredNote}
                    <button type="button" disabled={pending} onClick={() => leave(false)} className="font-medium text-ink underline underline-offset-2 disabled:opacity-50">
                      {f.undo}
                    </button>
                  </p>
                )}
                {/* Who it is: one menu, the photo's names first (components/faces/NameMenu.tsx). */}
                <NameMenu
                  lang={lang}
                  value={face.personId}
                  first={[...new Set([...(face.personId ? [face.personId] : []), ...choices])].map((id) => ({ id, name: nameOf(id), note: onOther.has(id) ? f.sheetOnOther : undefined }))}
                  all={people}
                  onChoose={answer}
                  onCreated={(created) => setPeople((all) => [...all, created])}
                  disabled={pending}
                />
                {/* The rest, quiet: take the name off, or leave an unknown face. */}
                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
                  {face.personId ? (
                    <button type="button" disabled={pending} onClick={unname} className="text-soft underline-offset-2 hover:text-ink hover:underline disabled:opacity-50">
                      {f.sheetRemove}
                    </button>
                  ) : (
                    <>
                      {!face.ignored && (
                        <button type="button" disabled={pending} onClick={() => leave(true)} className="text-soft underline-offset-2 hover:text-ink hover:underline disabled:opacity-50">
                          {f.ignoreFace}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setSkipped([...skipped, face.id]);
                          close();
                        }}
                        className="text-soft underline-offset-2 hover:text-ink hover:underline"
                      >
                        {f.whoDontKnow}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </>
          ) : extras.length > 0 ? (
            <div className="rounded-[18px] bg-card p-4 ring-1 ring-line">
              <p className="text-lg font-semibold">{f.extraTitle(list(extras))}</p>
              {used.size > 0 && <p className="mt-1 text-sm text-soft">{f.whoExtraHelp(list([...used]))}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={pending} onClick={takeOff} className="btn-primary rounded-full px-4 py-2 text-sm font-medium disabled:opacity-50">
                  {f.whoExtraRemove}
                </button>
                <button type="button" disabled={pending} onClick={keep} className="rounded-full bg-card px-4 py-2 text-sm ring-1 ring-line hover:ring-ink/30 disabled:opacity-50">
                  {f.extraKeep}
                </button>
              </div>
            </div>
          ) : (
            <p className="rounded-[18px] bg-card p-4 text-sm ring-1 ring-line">{f.whoDone}</p>
          )}
          {/* Moving on is quiet when something is still open here, and the main step once the photo is done. */}
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            {face || extras.length > 0 ? (
              <button type="button" onClick={next} className="text-soft underline underline-offset-2 hover:text-ink">
                {f.whoSkipPhoto}
              </button>
            ) : (
              <button type="button" onClick={next} className="btn-primary rounded-full px-5 py-2.5 font-medium">
                {f.whoNextPhoto}
              </button>
            )}
            {/* Every box on the photo, those not asked about here too (and one taken off by mistake). */}
            <Link href={`/m/${photo.memoryId}/faces`} className="text-soft underline underline-offset-2 hover:text-ink">
              {f.whoAllFaces}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
