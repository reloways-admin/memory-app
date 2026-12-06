"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { autoNamed, checkAuto, type FaceSuggestion } from "@/app/face-actions";
import type { Lang } from "@/lib/dates";
import { faceCrop, frameInCrop } from "@/lib/faces";
import { MESSAGES } from "@/lib/i18n/messages";

function Note({ children }: { children: React.ReactNode }) {
  return <div className="mt-6 max-w-xl rounded-[20px] bg-card p-5 ring-1 ring-line">{children}</div>;
}

/**
 * Going through what the site marked by itself (admins; "Find X by face", and the person's page:
 * components/faces/SiteFound.tsx): every face shown stays theirs unless it is set to "no"; saving
 * takes those back and keeps the rest as checked, then the next ones come.
 */
export function AutoCheck({
  lang,
  personId,
  name,
  onNamed,
  onBack,
  backLabel,
}: {
  lang: Lang;
  personId: string;
  name: string;
  onNamed: (n: number) => void;
  onBack: () => void;
  backLabel?: string;
}) {
  const f = MESSAGES[lang].faces;
  const [items, setItems] = useState<FaceSuggestion[] | null>(null);
  const [left, setLeft] = useState(0);
  const [wrong, setWrong] = useState<string[]>([]);
  const [round, setRound] = useState(0);
  const [pending, start] = useTransition();
  const day = (iso: string | null) => (iso ? new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`)) : "");

  useEffect(() => {
    let live = true;
    void autoNamed(personId, 48).then((result) => {
      if (live) {
        setItems(result.items);
        setLeft(result.left);
        setWrong([]);
      }
    });
    return () => {
      live = false;
    };
  }, [personId, round]);

  const flip = (id: string) => setWrong((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));

  return (
    <section className="mt-6">
      <button type="button" onClick={onBack} className="text-sm font-medium text-soft underline underline-offset-2 hover:text-ink">
        {backLabel ?? f.checkBack}
      </button>
      <h2 className="mt-3 text-2xl font-semibold">{f.checkTitle}</h2>
      {items === null ? (
        <p className="mt-6 text-soft">{f.getReady}</p>
      ) : items.length === 0 ? (
        <Note>
          <p>{f.checkDone}</p>
        </Note>
      ) : (
        <>
          <p className="mt-1 text-soft">
            {f.checkHelp(name)} · {f.of(items.length, left)}
          </p>
          <div className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
            {items.map((item) => {
              const crop = faceCrop(item.box, item.width, item.height);
              const off = wrong.includes(item.faceId);
              return (
                <div key={item.faceId} className={`rounded-[16px] bg-card p-1.5 ring-1 transition ${off ? "opacity-50 ring-line" : "ring-2 ring-glow"}`}>
                  <Link href={`/m/${item.memoryId}`} target="_blank" className="block">
                    <span
                      role="img"
                      aria-label={day(item.day)}
                      className="relative block aspect-square w-full overflow-hidden rounded-[12px] bg-print bg-no-repeat"
                      style={{ backgroundImage: `url(${item.src})`, backgroundSize: `${crop.size}% auto`, backgroundPosition: `${crop.x}% ${crop.y}%` }}
                    >
                      <FaceFrame item={item} crop={crop} />
                    </span>
                  </Link>
                  <button
                    type="button"
                    aria-pressed={off}
                    onClick={() => flip(item.faceId)}
                    className={`mt-1.5 flex w-full items-center justify-center gap-1 rounded-full py-1.5 text-sm font-medium ring-1 ring-line ${off ? "bg-raised" : "bg-card"}`}
                  >
                    <span aria-hidden="true" className="text-base leading-none">×</span> {f.no}
                  </button>
                </div>
              );
            })}
          </div>
          <div className="sticky bottom-24 z-10 mt-5 flex flex-wrap items-center justify-end gap-3 rounded-[20px] bg-card/95 p-3 shadow-[var(--shadow)] ring-1 ring-line backdrop-blur md:bottom-4">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const result = await checkAuto(
                    personId,
                    items.map((item) => item.faceId).filter((id) => !wrong.includes(id)),
                    wrong,
                  );
                  if (result.ok) {
                    onNamed(result.named);
                    setRound(round + 1);
                  }
                })
              }
              className="btn-primary rounded-full px-6 py-3 font-medium disabled:opacity-50"
            >
              {f.checkSave(wrong.length)}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** A frame on the face the question is about, inside its square: clear even with more people near. */
export function FaceFrame({ item, crop }: { item: FaceSuggestion; crop: { size: number; x: number; y: number } }) {
  const at = frameInCrop(item.box, item.width, item.height, crop);
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute rounded-[8px] border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.4)]"
      style={{ left: `${at.left}%`, top: `${at.top}%`, width: `${at.width}%`, height: `${at.height}%` }}
    />
  );
}
