"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import {
  answerFaces,
  autoFaces,
  autoNamed,
  autoNameFaces,
  checkAuto,
  faceSuggestions,
  nameFace,
  notFoundPhotos,
  photosWithFaces,
  putBackPhotos,
  setFaceOptOut,
  takeOffPhotos,
  unnameFace,
  type FacePhoto,
  type FaceSuggestion,
  type NotFoundPhoto,
} from "@/app/face-actions";
import type { Lang } from "@/lib/dates";
import { FACES_TO_LEARN, faceCrop, frameInCrop } from "@/lib/faces";
import { MESSAGES } from "@/lib/i18n/messages";
import { CheckIcon } from "../Icons";

/**
 * Finding someone in the photos by their face (app/people/[id]/faces, lib/faces.ts): the site's
 * server looks at the photos for faces behind the scenes (lib/face-job.ts); a member taps their face
 * on a few photos, then says yes or no to the faces that may be theirs.
 */
export function FaceFinder({
  lang,
  personId,
  name,
  on,
  admin,
  own,
  optedOut,
  progress,
  named: firstNamed,
}: {
  lang: Lang;
  personId: string;
  name: string;
  on: boolean;
  admin: boolean;
  own: boolean;
  optedOut: boolean;
  progress: { done: number; total: number };
  named: number;
}) {
  const f = MESSAGES[lang].faces;
  const [named, setNamed] = useState(firstNamed);
  const [out, setOut] = useState(optedOut);
  const [pending, start] = useTransition();
  const step = named < FACES_TO_LEARN ? "pick" : "ask";
  const left = Math.max(0, progress.total - progress.done);

  if (!on) {
    return (
      <Note>
        <p className="font-medium">{f.off}</p>
        <p className="mt-1 text-sm text-soft">{admin ? f.offAdmin : f.offMember}</p>
        {admin && (
          <Link href="/family?tab=ai" className="btn-primary mt-4 inline-block rounded-full px-5 py-2.5 text-sm font-medium">
            {f.turnOn}
          </Link>
        )}
      </Note>
    );
  }

  const optOut = (own || admin) && (
    <div className="mt-10 border-t border-line pt-6">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            if ((await setFaceOptOut(personId, !out)).ok) {
              setOut(!out);
              if (!out) setNamed(0);
            }
          })
        }
        className="rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/30 disabled:opacity-50"
      >
        {out ? f.optIn(name) : own ? f.optOutOwn : f.optOut(name)}
      </button>
      {!out && <p className="mt-2 max-w-prose text-xs text-faint">{f.optOutHelp}</p>}
    </div>
  );

  if (out) {
    return (
      <>
        <Note>
          <p className="font-medium">{f.optedOut(name)}</p>
        </Note>
        {optOut}
      </>
    );
  }

  return (
    <>
      {left > 0 && <p className="mt-6 max-w-xl text-sm text-soft">{f.stillLooking(left)}</p>}
      {step === "pick" && <Pick lang={lang} personId={personId} name={name} named={named} onNamed={setNamed} />}
      {step === "ask" && <Ask lang={lang} personId={personId} name={name} named={named} onNamed={setNamed} admin={admin} />}
      {step === "ask" && admin && <NotFound lang={lang} personId={personId} name={name} named={named} />}
      <p className="mt-8 text-xs text-faint">{f.privacy}</p>
      {optOut}
    </>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <div className="mt-6 max-w-xl rounded-[20px] bg-card p-5 ring-1 ring-line">{children}</div>;
}

/**
 * For an admin: the photos with them in "Who's in it" where their face isn't found (a whole upload
 * named "for all"). All are ticked to come off; the ones where they are there after all are untapped
 * first. Done in one go, and undone the same way (app/face-actions.ts: takeOffPhotos, putBackPhotos).
 */
function NotFound({ lang, personId, name, named }: { lang: Lang; personId: string; name: string; named: number }) {
  const f = MESSAGES[lang].faces;
  const [items, setItems] = useState<NotFoundPhoto[] | null>(null);
  const [keep, setKeep] = useState<string[]>([]);
  const [taken, setTaken] = useState<string[]>([]);
  const [again, setAgain] = useState(0);
  const [pending, start] = useTransition();

  useEffect(() => {
    let live = true;
    void notFoundPhotos(personId).then((result) => {
      if (live) {
        setItems(result.ok ? result.items : []);
        setKeep([]);
      }
    });
    return () => {
      live = false;
    };
  }, [personId, named, again]);

  if (!items || (items.length === 0 && taken.length === 0)) return null;
  const off = items.filter((item) => !keep.includes(item.memoryId)).map((item) => item.memoryId);
  return (
    <section className="mt-10 rounded-[20px] bg-card p-5 ring-1 ring-line">
      {taken.length > 0 && (
        <p role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-[14px] bg-glow-soft px-4 py-3 text-sm font-medium">
          {f.takenOff(name, taken.length)}
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                if ((await putBackPhotos(personId, taken)).ok) {
                  setTaken([]);
                  setAgain(again + 1);
                }
              })
            }
            className="underline underline-offset-2 disabled:opacity-50"
          >
            {f.undo}
          </button>
        </p>
      )}
      {items.length > 0 && (
        <>
          <h2 className="text-lg font-semibold">{f.notFoundTitle(name, items.length)}</h2>
          <p className="mt-1 max-w-prose text-sm text-soft">{f.notFoundHelp(name)}</p>
          <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
            {items.map((item) => {
              const going = !keep.includes(item.memoryId);
              return (
                <button
                  key={item.memoryId}
                  type="button"
                  aria-pressed={going}
                  onClick={() => setKeep((list) => (going ? [...list, item.memoryId] : list.filter((id) => id !== item.memoryId)))}
                  className={`relative overflow-hidden rounded-[12px] transition ${going ? "ring-2 ring-glow" : "opacity-60 ring-1 ring-line"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.src} alt="" loading="lazy" decoding="async" className="aspect-square w-full object-cover" />
                  <span className="absolute bottom-1 start-1 flex items-center gap-1 rounded-full bg-card/90 px-2 py-0.5 text-xs font-medium">
                    {going ? <span aria-hidden="true">×</span> : <CheckIcon size={12} />}
                    {going ? f.offOne : f.keepOne}
                  </span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            disabled={pending || off.length === 0}
            onClick={() =>
              start(async () => {
                const result = await takeOffPhotos(personId, off);
                if (result.ok) {
                  setTaken(result.taken);
                  // The ones kept stay as they are; the list closes until the page is opened again.
                  setItems([]);
                }
              })
            }
            className="btn-primary mt-4 rounded-full px-5 py-2.5 text-sm font-medium disabled:opacity-50"
          >
            {f.takeOffButton(name, off.length)}
          </button>
        </>
      )}
    </section>
  );
}

/** Step 1: their face on a few photos, tapped by hand. */
function Pick({ lang, personId, name, named, onNamed }: { lang: Lang; personId: string; name: string; named: number; onNamed: (n: number) => void }) {
  const f = MESSAGES[lang].faces;
  const [photos, setPhotos] = useState<FacePhoto[] | null>(null);
  const [page, setPage] = useState(0);
  const [at, setAt] = useState(0);
  const [last, setLast] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let live = true;
    void photosWithFaces(personId, page).then((result) => {
      if (live) {
        setPhotos(result.items);
        setAt(0);
      }
    });
    return () => {
      live = false;
    };
  }, [personId, page]);

  const photo = photos?.[at];
  const next = () => (photos && at + 1 < photos.length ? setAt(at + 1) : setPage(page + 1));

  return (
    <section className="mt-6 max-w-2xl">
      <p className="text-xs font-semibold tracking-[0.18em] text-glow uppercase rtl:tracking-normal">{f.step1}</p>
      <h2 className="mt-1 text-2xl font-semibold">{f.pickTitle(name)}</h2>
      <p className="mt-1 text-soft">{f.pickHelp(FACES_TO_LEARN)}</p>
      {photos === null ? (
        <p className="mt-6 text-soft">{f.getReady}</p>
      ) : !photo ? (
        <Note>
          <p>{f.noPhotos}</p>
        </Note>
      ) : (
        <div className="mt-5 flex justify-center overflow-hidden rounded-[18px] bg-print">
          <div className="relative w-fit">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.src} alt="" className="block h-auto max-h-[70vh] w-auto max-w-full" />
          {photo.faces.map((face) => {
            const theirs = face.personId === personId;
            const other = face.personId && !theirs;
            return (
              <button
                key={face.id}
                type="button"
                disabled={pending || !!other || theirs}
                aria-label={other ? (face.name ?? "") : name}
                onClick={() =>
                  start(async () => {
                    const result = await nameFace(face.id, personId);
                    if (result.ok) {
                      setLast(face.id);
                      onNamed(result.named);
                      next();
                    }
                  })
                }
                className={`absolute rounded-[10px] border-2 outline outline-1 outline-black/30 transition ${theirs ? "border-[3px] border-glow" : other ? "border-white/50" : "border-white hover:border-[3px] hover:border-glow focus-visible:border-[3px] focus-visible:border-glow"}`}
                style={{ left: `${face.box.x * 100}%`, top: `${face.box.y * 100}%`, width: `${face.box.w * 100}%`, height: `${face.box.h * 100}%` }}
              >
                {other && <span className="absolute -top-6 start-0 whitespace-nowrap rounded-full bg-black/60 px-2 py-0.5 text-xs text-white">{face.name}</span>}
              </button>
            );
          })}
          </div>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <span className="text-sm font-medium">{f.chosen}</span>
        <span className="flex gap-1.5">
          {Array.from({ length: FACES_TO_LEARN }, (_, i) => (
            <span key={i} className={`grid h-7 w-7 place-items-center rounded-full ${i < named ? "bg-glow text-ink" : "border-2 border-dashed border-faint"}`}>
              {i < named && <CheckIcon size={14} />}
            </span>
          ))}
        </span>
        <span className="text-sm text-soft">{f.of(Math.min(named, FACES_TO_LEARN), FACES_TO_LEARN)}</span>
        {last && (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                if ((await unnameFace(last)).ok) {
                  setLast(null);
                  onNamed(Math.max(0, named - 1));
                }
              })
            }
            className="text-sm font-medium text-soft underline underline-offset-2 hover:text-ink"
          >
            {f.undo}
          </button>
        )}
      </div>
      <div className="mt-5 flex gap-2">
        <button type="button" disabled={pending || !photo} onClick={next} className="rounded-full bg-card px-5 py-2.5 text-sm font-medium ring-1 ring-line hover:ring-ink/30 disabled:opacity-50">
          {f.another}
        </button>
      </div>
      <p className="mt-3 max-w-prose text-sm text-soft">{f.pickOwn}</p>
    </section>
  );
}

type AutoState = Awaited<ReturnType<typeof autoFaces>>;

/**
 * Step 2: yes or no to the faces that may be theirs, a batch at a time. For an admin, once enough
 * faces were said yes to by hand, the site can mark the ones it is sure of at once (lib/faces.ts:
 * sureFaces), and what it marked is gone through after (AutoCheck).
 */
function Ask({ lang, personId, name, named, onNamed, admin }: { lang: Lang; personId: string; name: string; named: number; onNamed: (n: number) => void; admin: boolean }) {
  const f = MESSAGES[lang].faces;
  const [mode, setMode] = useState<"ask" | "check">("ask");
  const [auto, setAuto] = useState<AutoState | null>(null);
  const [items, setItems] = useState<FaceSuggestion[] | null>(null);
  const [left, setLeft] = useState(0);
  const [answers, setAnswers] = useState<Record<string, "yes" | "no">>({});
  const [note, setNote] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [pending, start] = useTransition();
  const day = (iso: string | null) => (iso ? new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`)) : "");

  useEffect(() => {
    let live = true;
    void faceSuggestions(personId, 24).then((result) => {
      if (live) {
        setItems(result.items);
        setLeft(result.left);
        setAnswers({});
      }
    });
    if (admin) void autoFaces(personId).then((result) => live && setAuto(result));
    return () => {
      live = false;
    };
  }, [personId, round, admin]);

  const yes = Object.entries(answers).filter(([, answer]) => answer === "yes").map(([id]) => id);
  const no = Object.entries(answers).filter(([, answer]) => answer === "no").map(([id]) => id);
  const set = (id: string, answer: "yes" | "no") => setAnswers((now) => (now[id] === answer ? Object.fromEntries(Object.entries(now).filter(([key]) => key !== id)) : { ...now, [id]: answer }));
  // "Yes to all": every face of this batch that isn't already a no. Then a glance, the wrong ones set to no, and save.
  const allYes = () => setAnswers((now) => Object.fromEntries((items ?? []).map((item) => [item.faceId, now[item.faceId] === "no" ? "no" : "yes"])));
  const allAnswered = !!items?.length && items.every((item) => answers[item.faceId]);

  if (mode === "check")
    return (
      <AutoCheck
        lang={lang}
        personId={personId}
        name={name}
        onNamed={onNamed}
        onBack={() => {
          setMode("ask");
          setRound(round + 1);
        }}
      />
    );

  return (
    <section className="mt-6">
      <p className="text-xs font-semibold tracking-[0.18em] text-glow uppercase rtl:tracking-normal">{f.step2}</p>
      <h2 className="mt-1 text-2xl font-semibold">{f.askTitle(name)}</h2>
      {note && (
        <p role="status" className="mt-4 rounded-[14px] bg-glow-soft px-4 py-3 text-sm font-medium">
          {note}
        </p>
      )}
      {admin && auto?.ok && (auto.hand < auto.need || auto.sure > 0 || auto.unchecked > 0) && (
        <div className="mt-4 rounded-[18px] bg-card p-4 ring-1 ring-line">
          {auto.hand < auto.need ? (
            <p className="text-sm text-soft">{f.autoWait(auto.hand, auto.need)}</p>
          ) : auto.sure > 0 ? (
            <>
              <p className="font-medium">{f.autoTitle(auto.sure, name)}</p>
              <p className="mt-1 max-w-prose text-sm text-soft">{f.autoHelp}</p>
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const result = await autoNameFaces(personId);
                    if (result.ok) {
                      onNamed(result.named);
                      setNote(f.autoDone(result.marked));
                      setRound(round + 1);
                    }
                  })
                }
                className="btn-primary mt-3 rounded-full px-5 py-2.5 text-sm font-medium disabled:opacity-50"
              >
                {f.autoMark(auto.sure)}
              </button>
            </>
          ) : null}
          {auto.unchecked > 0 && (
            <button
              type="button"
              onClick={() => setMode("check")}
              className={`${auto.hand < auto.need || auto.sure > 0 ? "mt-3 " : ""}rounded-full bg-card px-5 py-2.5 text-sm font-medium ring-1 ring-line hover:ring-ink/30`}
            >
              {f.checkOpen(auto.unchecked)}
            </button>
          )}
        </div>
      )}
      {items === null ? (
        <p className="mt-6 text-soft">{f.getReady}</p>
      ) : items.length === 0 ? (
        <Note>
          <p>{f.none(name)}</p>
        </Note>
      ) : (
        <>
          <p className="mt-1 text-soft">{f.askHelp(items.length)}</p>
          <p className="mt-2 inline-block rounded-full bg-glow-soft px-3 py-1 text-sm font-medium">{f.askLeft(left)}</p>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {items.map((item) => {
              const crop = faceCrop(item.box, item.width, item.height);
              const answer = answers[item.faceId];
              return (
                <div key={item.faceId} className={`rounded-[16px] bg-card p-2 ring-1 transition ${answer === "yes" ? "ring-2 ring-glow" : "ring-line"} ${answer === "no" ? "opacity-50" : ""}`}>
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
                  {item.day && <p className="mt-1.5 truncate px-1 text-xs text-faint">{day(item.day)}</p>}
                  <div className="mt-1.5 flex gap-1.5">
                    <button
                      type="button"
                      aria-pressed={answer === "yes"}
                      onClick={() => set(item.faceId, "yes")}
                      className={`flex flex-1 items-center justify-center gap-1 rounded-full py-1.5 text-sm font-medium ring-1 ring-line ${answer === "yes" ? "bg-glow text-ink ring-glow" : "bg-card"}`}
                    >
                      <CheckIcon size={14} /> {f.yes}
                    </button>
                    <button
                      type="button"
                      aria-pressed={answer === "no"}
                      onClick={() => set(item.faceId, "no")}
                      className={`flex flex-1 items-center justify-center gap-1 rounded-full py-1.5 text-sm font-medium ring-1 ring-line ${answer === "no" ? "bg-raised" : "bg-card"}`}
                    >
                      <span aria-hidden="true" className="text-base leading-none">×</span> {f.no}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="sticky bottom-24 z-10 mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-card/95 p-3 shadow-[var(--shadow)] ring-1 ring-line backdrop-blur md:bottom-4">
            <span className="max-w-md text-xs text-soft">{f.openNote}</span>
            <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={pending || allAnswered}
              onClick={allYes}
              className="flex items-center gap-1.5 rounded-full bg-card px-5 py-3 font-medium ring-1 ring-line hover:ring-ink/30 disabled:opacity-50"
            >
              <CheckIcon size={16} /> {f.allYes}
            </button>
            <button
              type="button"
              disabled={pending || (yes.length === 0 && no.length === 0)}
              onClick={() =>
                start(async () => {
                  const result = await answerFaces(personId, yes, no);
                  if (result.ok) {
                    onNamed(result.named);
                    setNote(f.saved(name, result.named));
                    setRound(round + 1);
                  }
                })
              }
              className="btn-primary rounded-full px-6 py-3 font-medium disabled:opacity-50"
            >
              {f.save(name, yes.length)}
            </button>
            </div>
          </div>
        </>
      )}
      {!note && named > 0 && <p className="mt-4 text-sm text-soft">{f.saved(name, named)}</p>}
    </section>
  );
}

/**
 * Going through what the site marked by itself (admins): every face shown stays theirs unless it is
 * set to "no"; saving takes those back and keeps the rest as checked, then the next ones come.
 */
function AutoCheck({ lang, personId, name, onNamed, onBack }: { lang: Lang; personId: string; name: string; onNamed: (n: number) => void; onBack: () => void }) {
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
        {f.checkBack}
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
function FaceFrame({ item, crop }: { item: FaceSuggestion; crop: { size: number; x: number; y: number } }) {
  const at = frameInCrop(item.box, item.width, item.height, crop);
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute rounded-[8px] border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.4)]"
      style={{ left: `${at.left}%`, top: `${at.top}%`, width: `${at.width}%`, height: `${at.height}%` }}
    />
  );
}
