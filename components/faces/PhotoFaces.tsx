"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { removeFromPhoto } from "@/app/actions";
import { confirmFaces, fixFace, ignoreFace, keepOnPhoto, putBackOnPhoto } from "@/app/face-actions";
import type { Lang } from "@/lib/dates";
import type { FaceBox } from "@/lib/faces";
import { MESSAGES } from "@/lib/i18n/messages";
import { NameMenu } from "./NameMenu";

type PhotoFace = { id: string; box: FaceBox; personId: string | null; name: string | null; auto?: boolean; ignored?: boolean };

/**
 * One photo with a frame on every face found and the name of whoever it was named for
 * (app/m/[id]/faces). A tap on a face: "not them" takes the name back, or someone else is chosen
 * for it (app/face-actions.ts: fixFace), saved as it is chosen; a new name makes a new card, so the
 * person is everywhere on the site at once. A face of someone not known can be left (ignoreFace). The
 * photo's "Who's in it" follows. For an admin, a name the site gave by itself can be confirmed right
 * here, one face or the whole photo (confirmFaces).
 */
export function PhotoFaces({
  lang,
  src,
  faces,
  people: first,
  memoryId,
  extras = [],
  inPhoto = [],
  canConfirm = false,
}: {
  lang: Lang;
  src: string;
  faces: PhotoFace[];
  people: { id: string; name: string }[];
  memoryId: string;
  /** In "Who's in it" without a face here, once every face is named (app/m/[id]/faces), for whoever may edit the photo. */
  extras?: { id: string; name: string }[];
  /** Everyone in "Who's in it" here: first in the menu of names. */
  inPhoto?: string[];
  /** An admin: the site's own names here can be confirmed. */
  canConfirm?: boolean;
}) {
  const f = MESSAGES[lang].faces;
  const router = useRouter();
  const [at, setAt] = useState<string | null>(faces.length === 1 ? faces[0].id : null);
  const [people, setPeople] = useState(first);
  const [pending, start] = useTransition();
  const face = faces.find((one) => one.id === at) ?? null;
  const panel = useRef<HTMLDivElement>(null);
  // Who left "Who's in it" as the faces were named (lib/face-fix.ts: followFaces), a tap from coming back.
  const [gone, setGone] = useState<string[]>([]);
  const [kept, setKept] = useState(false);
  const nameOf = (id: string) => people.find((one) => one.id === id)?.name ?? extras.find((one) => one.id === id)?.name ?? "…";
  const list = (ids: string[]) => new Intl.ListFormat(lang, { type: "conjunction" }).format(ids.map(nameOf));

  // Names the site gave by itself here, nobody checked yet: confirmed in one tap.
  const unchecked = canConfirm ? faces.filter((one) => one.auto && one.personId && one.name) : [];
  const confirm = (faceId: string | null) =>
    start(async () => {
      if ((await confirmFaces(memoryId, faceId)).ok) router.refresh();
    });

  const save = (to: string | null) =>
    start(async () => {
      const result = face ? await fixFace(face.id, to) : null;
      if (result?.ok) {
        if (result.gone?.length) setGone(result.gone);
        router.refresh();
      }
    });

  // "Don't know them, leave it" (or undo): the site stops asking about this face.
  const leave = (ignore: boolean) =>
    start(async () => {
      const result = face ? await ignoreFace(face.id, ignore) : null;
      if (result?.ok) {
        if (result.gone?.length) setGone(result.gone);
        router.refresh();
      }
    });

  return (
    <section className="mt-6">
      <p className="text-soft">{faces.length ? f.fixHelp : f.fixNone}</p>
      {gone.length > 0 && (
        <p role="status" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[14px] bg-glow-soft px-4 py-3 text-sm font-medium">
          {f.followGone(list(gone), gone.length)}
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                if ((await putBackOnPhoto(memoryId, gone)).ok) {
                  setGone([]);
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
      {!gone.length && !kept && extras.length > 0 && (
        <div className="mt-4 rounded-[14px] bg-glow-soft px-4 py-3 text-sm">
          <p className="font-medium">{f.extraTitle(list(extras.map((one) => one.id)))}</p>
          <p className="mt-0.5 text-soft">{f.extraHelp}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  if ((await removeFromPhoto(memoryId, extras.map((one) => one.id))).ok) {
                    setGone(extras.map((one) => one.id));
                    router.refresh();
                  }
                })
              }
              className="btn-primary rounded-full px-4 py-1.5 text-sm font-medium disabled:opacity-50"
            >
              {f.extraRemove}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  await keepOnPhoto(memoryId, extras.map((one) => one.id));
                  setKept(true);
                })
              }
              className="rounded-full bg-card px-4 py-1.5 text-sm ring-1 ring-line hover:ring-ink/30"
            >
              {f.extraKeep}
            </button>
          </div>
        </div>
      )}
      {unchecked.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] bg-raised px-4 py-3 text-sm">
          <span className="min-w-0 flex-1">{f.siteNamedHere(new Intl.ListFormat(lang, { type: "conjunction" }).format(unchecked.map((one) => one.name!)))}</span>
          <button type="button" disabled={pending} onClick={() => confirm(null)} className="btn-primary rounded-full px-4 py-1.5 text-sm font-medium disabled:opacity-50">
            {f.allRight}
          </button>
        </div>
      )}
      {/* On a computer the choices sit beside the photo; on a phone, under it. */}
      <div className="mt-5 md:grid md:grid-cols-[minmax(0,1fr)_300px] md:items-start md:gap-5">
      <div className="flex justify-center overflow-hidden rounded-[18px] bg-print">
        <div className="relative w-fit">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="" className="block h-auto max-h-[70vh] w-auto max-w-full" />
          {faces.map((one) => (
            <button
              key={one.id}
              type="button"
              aria-label={one.name ?? (one.ignored ? f.ignoredLabel : f.fixUnknown)}
              aria-pressed={one.id === at}
              onClick={() => {
                setAt(one.id);
                // On a phone the choices are under the photo: a tap brings them into view.
                window.setTimeout(() => panel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 60);
              }}
              className={`absolute rounded-[10px] outline outline-1 outline-black/30 transition ${one.id === at ? "border-[3px] border-glow" : one.personId ? "border-2 border-white" : one.ignored ? "border border-dotted border-white/50" : "border-2 border-dashed border-white/80"} hover:border-[3px] hover:border-glow focus-visible:border-[3px] focus-visible:border-glow`}
              style={{ left: `${one.box.x * 100}%`, top: `${one.box.y * 100}%`, width: `${one.box.w * 100}%`, height: `${one.box.h * 100}%` }}
            >
              {one.name && <span className="absolute -top-6 start-0 whitespace-nowrap rounded-full bg-black/60 px-2 py-0.5 text-xs text-white">{one.name}</span>}
              {!one.name && one.ignored && <span className="absolute -top-6 start-0 whitespace-nowrap rounded-full bg-black/40 px-2 py-0.5 text-xs text-white/80">{f.ignoredLabel}</span>}
            </button>
          ))}
        </div>
      </div>
      {face && (
        <div ref={panel} className="mt-4 scroll-mb-28 rounded-[18px] bg-card p-4 ring-1 ring-line md:sticky md:top-24 md:mt-0">
          <p className="font-medium">{face.name ?? f.fixUnknown}</p>
          {canConfirm && face.auto && face.personId && face.name && (
            <>
              <p className="mt-1 text-sm text-soft">{f.siteNamedOne}</p>
              <button
                type="button"
                disabled={pending}
                onClick={() => confirm(face.id)}
                className="btn-primary mt-3 flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium disabled:opacity-50"
              >
                <span aria-hidden="true">✓</span> {f.rightIs(face.name)}
              </button>
            </>
          )}
          {face.ignored && !face.personId && (
            <p className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-soft">
              {f.ignoredNote}
              <button type="button" disabled={pending} onClick={() => leave(false)} className="underline underline-offset-2 hover:text-ink disabled:opacity-50">
                {f.undo}
              </button>
            </p>
          )}
          <p className="mt-4 text-xs text-faint">{f.fixWhoHelp}</p>
          {/* Who it is: one menu, the photo's names first; chosen is saved at once, a new name makes a new card (components/faces/NameMenu.tsx). */}
          <NameMenu
            lang={lang}
            value={face.personId}
            first={[...new Set([...faces.flatMap((one) => (one.personId ? [one.personId] : [])), ...inPhoto])]
              .filter((id) => people.some((person) => person.id === id))
              .map((id) => ({ id, name: nameOf(id), note: id !== face.personId && faces.some((one) => one.personId === id) ? f.sheetOnOther : undefined }))}
            all={people}
            onChoose={(id) => save(id)}
            onCreated={(created) => setPeople((all) => [...all, created])}
            disabled={pending}
          />
          {/* The rest, quiet: take the name off, or leave an unknown face. */}
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {face.personId && face.name && (
              <button type="button" disabled={pending} onClick={() => save(null)} className="text-soft underline-offset-2 hover:text-ink hover:underline disabled:opacity-50">
                × {f.fixNot(face.name)}
              </button>
            )}
            {!face.personId && !face.ignored && (
              <button type="button" disabled={pending} onClick={() => leave(true)} className="text-soft underline-offset-2 hover:text-ink hover:underline disabled:opacity-50">
                {f.ignoreFace}
              </button>
            )}
          </div>
        </div>
      )}
      </div>
    </section>
  );
}
