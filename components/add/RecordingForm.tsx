"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createRecording, prepareRecording, uploadMode } from "@/app/actions";
import { ShareWhere } from "@/components/ShareWhere";
import { AUDIO_ACCEPT, AUDIO_MAX_BYTES, AUDIO_TYPES, PEAK_COUNT, RECORD_MAX_SECONDS, audioExtOf, formatDuration, type AudioExt } from "@/lib/audio";
import { lengthOf, readSound } from "@/lib/audio-browser";
import type { Lang } from "@/lib/dates";
import { dateFromFileName } from "@/lib/import/filename-date";
import { MESSAGES } from "@/lib/i18n/messages";
import { useDraft } from "@/lib/use-draft";
import { AudioPlayer } from "../AudioPlayer";
import { DateField, type DateState } from "../DateField";
import { CheckIcon, MicIcon, RedoIcon, StopIcon } from "../Icons";
import { PeoplePicker, type Option } from "../PeoplePicker";
import { NO_PLACE, PlaceField, type PlaceValue } from "../PlaceField";
import { uploadFile } from "./photo-files";

/** A recording ready to keep: the file as it is, and what was read from it. */
type Take = { blob: Blob; ext: AudioExt; url: string; duration: number | null; peaks: number[] | null; takenAt: string | null };

/** The file types recording here can make, best first: Safari makes .m4a (AAC), Chrome and Firefox .webm (Opus). */
const RECORD_TYPES = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];

/** PEAK_COUNT heights from the levels heard while recording (one about every tenth of a second). */
function peaksFromLevels(levels: number[]): number[] | null {
  if (levels.length < 2) return null;
  const out: number[] = [];
  for (let i = 0; i < PEAK_COUNT; i++) {
    const from = Math.floor((i / PEAK_COUNT) * levels.length);
    const to = Math.max(from + 1, Math.floor(((i + 1) / PEAK_COUNT) * levels.length));
    out.push(Math.max(...levels.slice(from, to)));
  }
  const loudest = Math.max(...out, 0.0001);
  return out.map((value) => Math.max(4, Math.round((value / loudest) * 100)));
}

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Adding a recording: recorded here (ready, recording, listen before saving) or a file from the
 * phone or the computer, kept as it is. First "whose voice is it?": the remembered person's own,
 * or someone telling about them. Then a title, a few words, the date, the people and the place,
 * as for a story. Nothing is uploaded before "Save the recording".
 */
export function RecordingForm({
  how,
  lang,
  name,
  voice,
  people: initialPeople,
  places,
  share = null,
}: {
  how: "record" | "file";
  lang: Lang;
  /** The remembered person's name, in the reader's language. */
  name: string;
  /** Chosen before coming here (from their voice page), else asked. */
  voice: "own" | "told" | null;
  people: Option[];
  places: Option[];
  /** While the place has the selection on: for everyone or personal (components/ShareWhere.tsx). */
  share?: { admin: boolean } | null;
}) {
  const t = MESSAGES[lang];
  const r = t.rec;
  const router = useRouter();
  const [whose, setWhose] = useState<"own" | "told" | null>(voice ?? (how === "record" ? "told" : null));
  const [take, setTake] = useState<Take | null>(null);
  const [title, setTitle, clearTitle] = useDraft(`audio:title`, "");
  const [text, setText, clearText] = useDraft(`audio:text`, "");
  const [date, setDate] = useState<DateState>({ precision: "none", value: "", approx: false });
  const [fromName, setFromName] = useState(false);
  const [personIds, setPersonIds] = useState<string[]>([]);
  const [where, setWhere] = useState<PlaceValue>(NO_PLACE);
  const [people, setPeople] = useState(initialPeople);
  const [error, setError] = useState<string | null>(null);
  // Voices go to the personal area by default; for everyone when chosen (an admin's straight in).
  const [shareTo, setShareTo] = useState<"all" | "personal">("personal");
  const [pending, start] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);

  // A take's address in the browser is let go when it is replaced or the page is left.
  useEffect(() => () => {
    if (take) URL.revokeObjectURL(take.url);
  }, [take]);

  async function chooseFile(file: File | undefined) {
    setError(null);
    if (!file) return;
    const ext = audioExtOf(file);
    if (!ext) return setError(r.fileBad);
    if (file.size === 0 || file.size > AUDIO_MAX_BYTES) return setError(file.size ? r.tooBig : r.fileBad);
    const url = URL.createObjectURL(file);
    const sound = await readSound(file, file.name);
    const named = dateFromFileName(file.name);
    setTake({ blob: file, ext, url, duration: sound?.duration ?? (await lengthOf(url)), peaks: sound?.peaks ?? null, takenAt: named?.takenAt ?? null });
    if (named) {
      setDate({ precision: "day", value: named.day, approx: false });
      setFromName(true);
    }
  }

  function save() {
    setError(null);
    if (!take) return;
    if (!whose) return setError(r.chooseWhose);
    start(async () => {
      try {
        const place = await prepareRecording(take.ext);
        if (!place) return setError(r.fileBad);
        await uploadFile(place.path, take.blob, await uploadMode(), AUDIO_TYPES[take.ext]);
        // Recorded here without a date: it sits on the day it was told.
        const when = date.precision === "none" ? (how === "record" ? today() : null) : date.value;
        const result = await createRecording({
          id: place.id,
          audioPath: place.path,
          ownVoice: whose === "own",
          title: title.trim() || null,
          text,
          date: when,
          approx: date.approx,
          duration: take.duration,
          bytes: take.blob.size,
          peaks: take.peaks,
          takenAt: take.takenAt,
          personIds,
          placeId: where.placeId,
          placeName: where.placeName,
          where: share ? shareTo : undefined,
          spot: where.spot,
        });
        if (!result.ok) return setError(t.common.error);
        clearTitle();
        clearText();
        router.push(`/m/${result.id}`);
        router.refresh();
      } catch {
        setError(t.common.error);
      }
    });
  }

  const labels = { play: t.voice.play, pause: t.voice.pause, cantPlay: t.voice.cantPlay, download: t.voice.download, seek: t.voice.seek };

  return (
    <div className="space-y-8">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">{r.whose}</legend>
        <div className="flex flex-wrap gap-2">
          {(["own", "told"] as const).map((choice) => (
            <button
              key={choice}
              type="button"
              aria-pressed={whose === choice}
              onClick={() => setWhose(choice)}
              className={`rounded-full px-4 py-2 text-[15px] font-medium ring-1 transition ${
                whose === choice ? (choice === "own" ? "bg-glow text-glow-ink ring-glow" : "bg-ink text-paper ring-ink") : "bg-card ring-line hover:ring-ink/30"
              }`}
            >
              <bdi>{choice === "own" ? r.own(name) : r.told(name)}</bdi>
            </button>
          ))}
        </div>
      </fieldset>

      {how === "record" ? (
        <Recorder lang={lang} take={take} onTake={setTake} labels={labels} own={whose === "own"} />
      ) : (
        <div className="rounded-[24px] bg-card p-5 ring-1 ring-line sm:p-6">
          <input ref={fileInput} type="file" accept={AUDIO_ACCEPT} hidden onChange={(event) => void chooseFile(event.target.files?.[0])} />
          {take ? (
            <div className="space-y-4">
              <AudioPlayer src={take.url} peaks={take.peaks} duration={take.duration} own={whose === "own"} title={r.yours} labels={labels} />
              <button type="button" onClick={() => fileInput.current?.click()} className="text-sm font-medium text-soft underline underline-offset-2 hover:text-ink">
                {r.otherFile}
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-start gap-3">
              <button type="button" onClick={() => fileInput.current?.click()} className="btn-primary rounded-full px-6 py-3 font-medium">
                {r.file}
              </button>
              <p className="text-sm text-soft">{r.fileHelp}</p>
            </div>
          )}
        </div>
      )}

      {take && (
        <div className="space-y-7">
          <label className="block">
            <span className="mb-1.5 block text-sm text-soft">{t.add.storyTitle}</span>
            <input dir="auto" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} placeholder={r.titlePlaceholder} className="field words text-lg" />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm text-soft">{t.edit.words}</span>
            <textarea dir="auto" value={text} onChange={(event) => setText(event.target.value)} placeholder={r.words} rows={3} maxLength={20000} className="field words text-lg leading-relaxed" />
          </label>
          <fieldset>
            <legend className="mb-1.5 text-sm text-soft">{t.edit.date}</legend>
            <DateField
              state={date}
              onChange={(next) => {
                setDate(next);
                setFromName(false);
              }}
              labels={{ exact: t.edit.exact, month: t.edit.month, year: t.edit.year, around: t.edit.around, noDate: t.edit.noDate }}
            />
            {fromName && <p className="mt-2 text-xs text-soft">{r.dateFromName}</p>}
            {how === "record" && date.precision === "none" && <p className="mt-2 text-xs text-soft">{r.noDateToday}</p>}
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
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {take && share && <ShareWhere lang={lang} value={shareTo} onChange={setShareTo} admin={share.admin} />}
      {take && (
        <button type="button" onClick={save} disabled={pending} className="btn-primary inline-flex items-center gap-2 rounded-full px-6 py-3 font-medium disabled:opacity-50">
          <CheckIcon size={18} />
          {pending ? r.uploading : r.save}
        </button>
      )}
    </div>
  );
}

/**
 * Recording here, in three states: ready (a big round button), recording (the sound's level as it
 * comes, the time, press to stop) and listen before saving (the take, "Record again"). The browser
 * asks for the microphone once. It stops by itself after RECORD_MAX_SECONDS.
 */
function Recorder({
  lang,
  take,
  onTake,
  labels,
  own,
}: {
  lang: Lang;
  take: Take | null;
  onTake: (take: Take | null) => void;
  labels: { play: string; pause: string; cantPlay: string; download: string; seek: string };
  own: boolean;
}) {
  const r = MESSAGES[lang].rec;
  const [state, setState] = useState<"ready" | "starting" | "recording" | "reading">("ready");
  const [problem, setProblem] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [live, setLive] = useState<number[]>([]);
  const session = useRef<{ recorder: MediaRecorder; stream: MediaStream; context: AudioContext; began: number; levels: number[]; timer: number; frame: number } | null>(null);

  // Leaving the page while recording lets the microphone go.
  useEffect(() => () => stopAll(), []);

  function stopAll() {
    const s = session.current;
    if (!s) return;
    clearInterval(s.timer);
    cancelAnimationFrame(s.frame);
    s.stream.getTracks().forEach((track) => track.stop());
    void s.context.close();
  }

  async function begin() {
    setProblem(null);
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) return setProblem(r.micMissing);
    setState("starting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (error) {
      setState("ready");
      return setProblem(error instanceof Error && error.name === "NotFoundError" ? r.micMissing : r.micDenied);
    }
    const type = RECORD_TYPES.find((candidate) => MediaRecorder.isTypeSupported(candidate));
    const recorder = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 96_000 } : undefined);
    const chunks: Blob[] = [];
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const levels: number[] = [];
    const began = performance.now();
    let lastLevel = 0;
    const listen = (now: number) => {
      analyser.getFloatTimeDomainData(samples);
      let peak = 0;
      for (const value of samples) peak = Math.max(peak, Math.abs(value));
      if (now - lastLevel > 100) {
        lastLevel = now;
        levels.push(peak);
        setLive((list) => [...list.slice(-(PEAK_COUNT - 1)), peak]);
      }
      if (session.current) session.current.frame = requestAnimationFrame(listen);
    };
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.onstop = async () => {
      const seconds = (performance.now() - began) / 1000;
      stopAll();
      session.current = null;
      setState("reading");
      const blob = new Blob(chunks, { type: recorder.mimeType || type || "audio/webm" });
      const ext = audioExtOf({ type: blob.type }) ?? "webm";
      const sound = await readSound(blob);
      onTake({ blob, ext, url: URL.createObjectURL(blob), duration: sound?.duration && Number.isFinite(sound.duration) ? sound.duration : seconds, peaks: sound?.peaks ?? peaksFromLevels(levels), takenAt: null });
      setState("ready");
      setLive([]);
      setElapsed(0);
    };
    const timer = window.setInterval(() => {
      const seconds = (performance.now() - began) / 1000;
      setElapsed(seconds);
      if (seconds >= RECORD_MAX_SECONDS && recorder.state === "recording") recorder.stop();
    }, 250);
    session.current = { recorder, stream, context, began, levels, timer, frame: 0 };
    session.current.frame = requestAnimationFrame(listen);
    // Small parts, so a long recording isn't held in one piece until the end.
    recorder.start(1000);
    setState("recording");
  }

  function finish() {
    const s = session.current;
    if (s && s.recorder.state === "recording") s.recorder.stop();
  }

  if (take && state === "ready") {
    return (
      <div className="rounded-[24px] bg-card p-5 text-center ring-1 ring-line sm:p-7">
        <p className="mb-4 font-semibold">{r.reviewTitle}</p>
        <div className="rounded-[18px] p-3 text-start ring-1 ring-line sm:p-4">
          <AudioPlayer src={take.url} peaks={take.peaks} duration={take.duration} own={own} title={r.yours} labels={labels} />
        </div>
        <p className="mt-3 text-sm text-soft">{r.savedOnly}</p>
        <button type="button" onClick={() => onTake(null)} className="mt-4 inline-flex items-center gap-2 rounded-full bg-card px-5 py-2.5 font-medium ring-1 ring-line hover:ring-ink/30">
          <RedoIcon size={18} />
          {r.again}
        </button>
      </div>
    );
  }

  const recording = state === "recording";
  const bars = recording ? [...Array(Math.max(0, PEAK_COUNT - live.length)).fill(0), ...live] : [];
  const loudest = Math.max(0.05, ...live);
  return (
    <div className="rounded-[24px] bg-card px-5 py-7 text-center ring-1 ring-line sm:px-7">
      <p className="font-semibold" aria-live="polite">
        {recording ? r.recording : r.readyTitle}
      </p>
      <div className="relative mx-auto my-6 grid h-32 w-32 place-items-center">
        {recording && <span aria-hidden="true" className="absolute inset-0 animate-ping rounded-full bg-glow/20 [animation-duration:1.8s]" />}
        {recording && <span aria-hidden="true" className="absolute inset-0 rounded-full bg-glow-soft" />}
        <button
          type="button"
          onClick={recording ? finish : () => void begin()}
          disabled={state === "starting" || state === "reading"}
          aria-label={recording ? r.stop : r.start}
          className="relative grid h-24 w-24 place-items-center rounded-full bg-glow text-glow-ink shadow-[var(--shadow-lift)] transition hover:brightness-105 focus-visible:outline-offset-4 disabled:opacity-60"
        >
          {recording ? <StopIcon size={34} /> : <MicIcon size={36} />}
        </button>
      </div>
      {recording ? (
        <>
          <div dir="ltr" aria-hidden="true" className="mx-auto flex h-10 max-w-xs items-center gap-[2.5px]">
            {bars.map((level, index) => (
              <span key={index} style={{ height: `${Math.max(8, Math.min(100, (level / loudest) * 100))}%` }} className={`min-w-[2px] flex-1 rounded-full ${level ? "bg-glow" : "bg-ink/15"}`} />
            ))}
          </div>
          <p className="mt-3 text-sm tabular-nums text-soft">{r.stopHint(formatDuration(elapsed))}</p>
        </>
      ) : (
        <p className="mx-auto max-w-sm text-sm text-soft">{r.readyHelp}</p>
      )}
      {!recording && <p className="mt-2 text-xs text-faint">{r.limit}</p>}
      {problem && (
        <p role="alert" className="mx-auto mt-4 max-w-sm text-sm text-red-600">
          {problem}
        </p>
      )}
    </div>
  );
}
