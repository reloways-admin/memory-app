"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { fixFace } from "@/app/face-actions";
import type { Lang } from "@/lib/dates";
import type { FaceBox } from "@/lib/faces";
import { MESSAGES } from "@/lib/i18n/messages";

type PhotoFace = { id: string; box: FaceBox; personId: string | null; name: string | null };

/**
 * One photo with a frame on every face found and the name of whoever it was named for
 * (app/m/[id]/faces). A tap on a face: "not them" takes the name back, or someone else is chosen
 * for it (app/face-actions.ts: fixFace). The photo's "Who's in it" follows.
 */
export function PhotoFaces({ lang, src, faces, people }: { lang: Lang; src: string; faces: PhotoFace[]; people: { id: string; name: string }[] }) {
  const f = MESSAGES[lang].faces;
  const router = useRouter();
  const [at, setAt] = useState<string | null>(faces.length === 1 ? faces[0].id : null);
  const [pick, setPick] = useState("");
  const [pending, start] = useTransition();
  const face = faces.find((one) => one.id === at) ?? null;
  const panel = useRef<HTMLDivElement>(null);

  const save = (to: string | null) =>
    start(async () => {
      if (face && (await fixFace(face.id, to)).ok) {
        setPick("");
        router.refresh();
      }
    });

  return (
    <section className="mt-6">
      <p className="text-soft">{faces.length ? f.fixHelp : f.fixNone}</p>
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
              aria-label={one.name ?? f.fixUnknown}
              aria-pressed={one.id === at}
              onClick={() => {
                setAt(one.id);
                setPick("");
                // On a phone the choices are under the photo: a tap brings them into view.
                window.setTimeout(() => panel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 60);
              }}
              className={`absolute rounded-[10px] outline outline-1 outline-black/30 transition ${one.id === at ? "border-[3px] border-glow" : one.personId ? "border-2 border-white" : "border-2 border-dashed border-white/80"} hover:border-[3px] hover:border-glow focus-visible:border-[3px] focus-visible:border-glow`}
              style={{ left: `${one.box.x * 100}%`, top: `${one.box.y * 100}%`, width: `${one.box.w * 100}%`, height: `${one.box.h * 100}%` }}
            >
              {one.name && <span className="absolute -top-6 start-0 whitespace-nowrap rounded-full bg-black/60 px-2 py-0.5 text-xs text-white">{one.name}</span>}
            </button>
          ))}
        </div>
      </div>
      {face && (
        <div ref={panel} className="mt-4 scroll-mb-28 rounded-[18px] bg-card p-4 ring-1 ring-line md:sticky md:top-24 md:mt-0">
          <p className="font-medium">{face.name ?? f.fixUnknown}</p>
          {face.personId && face.name && (
            <button
              type="button"
              disabled={pending}
              onClick={() => save(null)}
              className="mt-3 flex items-center gap-1.5 rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/30 disabled:opacity-50"
            >
              <span aria-hidden="true" className="text-base leading-none">×</span> {f.fixNot(face.name)}
            </button>
          )}
          <label className="mt-4 block text-sm text-soft" htmlFor="face-who">
            {f.fixWho}
          </label>
          <div className="mt-1.5 flex flex-wrap gap-2">
            <select id="face-who" value={pick} onChange={(event) => setPick(event.target.value)} className="min-w-0 flex-1 rounded-full bg-card px-4 py-2 text-sm ring-1 ring-line">
              <option value="">{f.fixPick}</option>
              {people
                .filter((person) => person.id !== face.personId)
                .map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
            </select>
            <button type="button" disabled={pending || !pick} onClick={() => save(pick)} className="btn-primary rounded-full px-5 py-2 text-sm font-medium disabled:opacity-50">
              {f.fixSave}
            </button>
          </div>
        </div>
      )}
      </div>
    </section>
  );
}
