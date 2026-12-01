"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { addToInbox, knownFingerprints, sortNextInbox } from "@/app/import-actions";
import { prepareUploads, uploadMode } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { dateFromFileName, looksLikeScreenshot } from "@/lib/import/filename-date";
import { isDuplicate, isMeaningful } from "@/lib/import/phash";
import { fileFingerprint, filesFromDrop, filesFromInput, fingerprints, isPhotoFile, type PickedFile } from "@/lib/import/phash-browser";
import { exportPath, readTelegramExport, type ChatPhoto } from "@/lib/import/telegram";
import { clipTarget, isClipFile, pairClips, VIDEO_MAX_BYTES, videoTarget } from "@/lib/import/live-pairs";
import { preparePhoto, prepareVideo, uploadFile, type PreparedVideo } from "@/components/add/photo-files";

type Stage = "choose" | "working" | "done";
type Stats = { found: number; duplicates: number; unreadable: number; heic: number; fromChat: number; clips: number; videos: number; uploaded: number; toUpload: number; sorted: number; toSort: number };
const EMPTY: Stats = { found: 0, duplicates: 0, unreadable: 0, heic: 0, fromChat: 0, clips: 0, videos: 0, uploaded: 0, toUpload: 0, sorted: 0, toSort: 0 };
const CHUNK = 6;

/**
 * Many photos at once: picked on a phone, a folder on a computer, or a Telegram export. Each
 * photo is read and made small here, skipped when it is already in the place, uploaded, and put
 * in the bringer's "To review" list; then the AI sorts them a few at a time.
 */
export function PhotoImport({ lang, aiOn, waiting }: { lang: Lang; aiOn: boolean; waiting: number }) {
  const t = MESSAGES[lang];
  const m = t.import;
  const [stage, setStage] = useState<Stage>("choose");
  const [stats, setStats] = useState<Stats>(EMPTY);
  const [phase, setPhase] = useState<"reading" | "uploading" | "sorting">("reading");
  const [aiStopped, setAiStopped] = useState(false);
  const [over, setOver] = useState(false);
  const photosInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  async function bringIn(picked: PickedFile[]) {
    if (picked.length === 0) return;
    setStage("working");
    setPhase("reading");
    setAiStopped(false);
    const counts: Stats = { ...EMPTY };
    const show = () => setStats({ ...counts });

    // A Telegram export: its result.json says when each photo was sent and with which words.
    const json = picked.find((item) => /(^|\/)result\.json$/i.test(item.path));
    const chat = new Map<string, ChatPhoto>();
    if (json) {
      for (const photo of readTelegramExport(await json.file.text())) {
        chat.set(photo.path, photo);
        chat.set(photo.path.split("/").pop()!, photo);
      }
    }
    const source = json ? "telegram" : picked.some((item) => item.path.includes("/")) ? "folder" : "files";
    const photos = picked.filter((item) => isPhotoFile(item.file));
    // A Live Photo's moving seconds, kept next to it (lib/import/live-pairs.ts).
    const clips = pairClips(photos, picked);
    // Every other video is a memory of its own, its frame as its photo.
    const paired = new Set(clips.values());
    const videos = picked.filter((item) => isClipFile(item.file) && !paired.has(item) && item.file.size > 0 && item.file.size <= VIDEO_MAX_BYTES);
    const all = [...photos.map((item) => ({ item, video: false })), ...videos.map((item) => ({ item, video: true }))];
    counts.found = all.length;
    counts.videos = videos.length;
    counts.toUpload = all.length;
    show();

    const known = await knownFingerprints().catch(() => [] as string[]);
    const mode = await uploadMode();
    let batch: {
      picked: PickedFile;
      prepared: Awaited<ReturnType<typeof preparePhoto>>;
      hash: string | null;
      entry: ChatPhoto | undefined;
      clip: File | null;
      video: { file: File; duration: number } | null;
    }[] = [];

    const send = async () => {
      if (batch.length === 0) return;
      setPhase("uploading");
      const slots = await prepareUploads(batch.length);
      const items = [];
      for (const [i, item] of batch.entries()) {
        const slot = slots[i];
        await uploadFile(slot.full, item.prepared.full, mode);
        await uploadFile(slot.thumb, item.prepared.thumb, mode);
        // The clip as it came from the phone: a few seconds, too short to be worth making smaller here.
        // A video as it came: big ones go up in parts (components/add/photo-files.ts).
        let videoPath: string | null = null;
        if (item.video) {
          const target = videoTarget(slot.id, item.video.file);
          try {
            await uploadFile(target.path, item.video.file, mode, target.type);
            videoPath = target.path;
          } catch {
            counts.unreadable++;
            continue;
          }
        }
        let clipPath: string | null = null;
        if (item.clip) {
          const target = clipTarget(slot.id, item.clip);
          try {
            await uploadFile(target.path, item.clip, mode, target.type);
            clipPath = target.path;
          } catch {
            clipPath = null;
          }
        }
        const name = item.picked.file.name;
        const fromName = dateFromFileName(item.picked.path || name);
        const takenAt = item.prepared.takenAt ?? item.entry?.takenAt ?? fromName?.takenAt ?? null;
        const dateSource = item.prepared.takenAt ? "camera" : item.entry ? "chat" : fromName ? "name" : null;
        items.push({
          id: slot.id,
          source,
          fileName: name.slice(0, 300),
          fullPath: slot.full,
          thumbPath: slot.thumb,
          clipPath,
          kind: videoPath ? ("video" as const) : ("photo" as const),
          videoPath,
          duration: item.video ? item.video.duration : null,
          width: item.prepared.width,
          height: item.prepared.height,
          bytes: item.prepared.full.size + (clipPath && item.clip ? item.clip.size : 0) + (videoPath && item.video ? item.video.file.size : 0),
          takenAt,
          date: takenAt ? takenAt.slice(0, 10) : (fromName?.day ?? null),
          dateSource,
          lat: item.prepared.lat,
          lng: item.prepared.lng,
          phash: item.hash,
          chatText: item.entry?.text || null,
          chatFrom: item.entry?.from || null,
          flag: looksLikeScreenshot(name) ? ("screenshot" as const) : null,
        });
      }
      await addToInbox(items);
      counts.uploaded += batch.length;
      batch = [];
      show();
      setPhase("reading");
    };

    for (const { item, video } of all) {
      let prepared;
      try {
        prepared = video ? await prepareVideo(item.file) : await preparePhoto(item.file);
      } catch {
        counts.unreadable++;
        // An iPhone's HEIC photo opens only in Safari (and on the iPhone itself): say so.
        if (/\.(heic|heif)$/i.test(item.file.name)) counts.heic++;
        counts.toUpload--;
        show();
        continue;
      }
      // The stored fingerprint is the same in every browser: a photo's from its picture, a video's
      // from the file itself (browsers show different frames). The other kinds made before, from
      // this browser, still recognise what was brought in earlier.
      const prints = await fingerprints(prepared.thumb);
      const first = video ? (prepared as PreparedVideo).first : null;
      const opening = first ? (await fingerprints(first)).hash : null;
      const hash = video ? ((await fileFingerprint(item.file)) ?? opening ?? prints.hash) : prints.hash;
      const marks = [hash, opening, prints.hash, prints.legacy].filter((mark, index, all): mark is string => !!mark && isMeaningful(mark) && all.indexOf(mark) === index);
      if (marks.some((mark) => isDuplicate(mark, known))) {
        counts.duplicates++;
        counts.toUpload--;
        show();
        continue;
      }
      known.push(...marks);
      const entry = chat.get(exportPath(item.path)) ?? chat.get(item.file.name);
      if (entry) counts.fromChat++;
      const clip = video ? null : (clips.get(item)?.file ?? null);
      if (clip) counts.clips++;
      const kept = video ? { file: item.file, duration: (prepared as PreparedVideo).duration } : null;
      batch.push({ picked: item, prepared, hash, entry, clip, video: kept });
      if (batch.length >= CHUNK) await send();
    }
    await send();

    // The AI sorts what is waiting, a few photos per call, while this page stays open.
    if (aiOn && counts.uploaded > 0) {
      setPhase("sorting");
      counts.toSort = counts.uploaded;
      show();
      for (;;) {
        const result = await sortNextInbox(lang).catch(() => ({ ok: false as const, error: "failed" }));
        if (!result.ok) {
          setAiStopped(true);
          break;
        }
        counts.sorted = Math.min(counts.toSort, counts.sorted + result.sorted);
        show();
        if (result.left === 0 || result.sorted === 0) break;
      }
    }
    setStage("done");
  }

  const total = stats.toUpload || 1;
  const bar = (value: number, all: number) => (
    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
      <div className="h-full rounded-full bg-glow transition-[width] duration-500" style={{ width: `${Math.round((Math.min(value, all) / Math.max(1, all)) * 100)}%` }} />
    </div>
  );
  const chips = (
    <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-soft">
      <span>{m.found(stats.found)}</span>
      {stats.duplicates > 0 && <span>{m.duplicates(stats.duplicates)}</span>}
      {stats.unreadable > 0 && <span>{m.unreadable(stats.unreadable)}</span>}
      {stats.fromChat > 0 && <span>{m.fromChat(stats.fromChat)}</span>}
      {stats.clips > 0 && <span>{m.clips(stats.clips)}</span>}
      {stats.videos > 0 && <span>{m.videos(stats.videos)}</span>}
      {stats.heic > 0 && <span className="basis-full font-medium text-ink">{m.heic(stats.heic)}</span>}
    </p>
  );

  return (
    <div>
      {waiting > 0 && stage === "choose" && (
        <Link href="/inbox" className="mb-6 flex items-center justify-between gap-3 rounded-[18px] bg-glow-soft px-5 py-4 font-medium">
          <span className="flex items-center gap-2.5">
            <span className="h-2 w-2 rounded-full bg-glow shadow-[0_0_10px_var(--glow)]" />
            {m.waiting(waiting)}
          </span>
          <span className="text-sm">{m.review} →</span>
        </Link>
      )}

      {stage === "choose" && (
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={async (event) => {
            event.preventDefault();
            setOver(false);
            void bringIn(await filesFromDrop(event.dataTransfer.items));
          }}
          className={`rounded-[28px] border-2 border-dashed px-6 py-12 text-center transition-colors ${over ? "border-glow bg-glow-soft" : "border-line bg-card"}`}
        >
          <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className="mx-auto text-soft" aria-hidden="true">
            <rect x="3" y="5" width="18" height="14" rx="3" />
            <circle cx="9" cy="10" r="1.6" />
            <path d="m21 16-4.5-4.5L8 20" />
          </svg>
          <p className="mx-auto mt-4 max-w-sm text-lg font-semibold">{over ? m.dropActive : m.drop}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={() => photosInput.current?.click()} className="btn-primary rounded-full px-6 py-3 font-medium">
              {m.choosePhotos}
            </button>
            <button
              type="button"
              onClick={() => folderInput.current?.click()}
              className="hidden rounded-full bg-paper px-6 py-3 font-medium ring-1 ring-line hover:ring-ink/30 [@media(pointer:fine)]:inline-block"
            >
              {m.chooseFolder}
            </button>
          </div>
          <input ref={photosInput} type="file" accept="image/*,video/*,.json,.mov,.mp4,.m4v" multiple hidden onChange={(event) => void bringIn(filesFromInput(event.target.files))} />
          <input
            ref={folderInput}
            type="file"
            multiple
            hidden
            {...({ webkitdirectory: "" } as Record<string, string>)}
            onChange={(event) => void bringIn(filesFromInput(event.target.files))}
          />
        </div>
      )}

      {stage === "working" && (
        <section className="rounded-[28px] bg-card p-6 shadow-[var(--shadow)] ring-1 ring-line md:p-8" aria-live="polite">
          <div className="space-y-5">
            <div>
              <p className={`flex justify-between text-sm font-medium ${phase === "sorting" ? "text-soft" : ""}`}>
                <span>{phase === "reading" && stats.uploaded === 0 ? m.reading : m.uploading}</span>
                <span className="tabular-nums">
                  {stats.uploaded} / {stats.toUpload}
                </span>
              </p>
              {bar(stats.uploaded, total)}
            </div>
            {aiOn && (
              <div className={phase === "sorting" ? "" : "opacity-40"}>
                <p className="flex justify-between text-sm font-medium">
                  <span>{m.sorting}</span>
                  <span className="tabular-nums">
                    {stats.sorted} / {stats.toSort || stats.toUpload}
                  </span>
                </p>
                {bar(stats.sorted, stats.toSort || stats.toUpload)}
              </div>
            )}
          </div>
          {chips}
          <p className="mt-5 flex items-center gap-2 text-sm text-faint">
            <span className="h-2 w-2 animate-pulse rounded-full bg-glow" />
            {m.keepOpen}
          </p>
        </section>
      )}

      {stage === "done" && (
        <section className="rounded-[28px] bg-card p-8 text-center shadow-[var(--shadow)] ring-1 ring-line">
          <p className="text-2xl font-semibold tracking-tight">{stats.uploaded > 0 ? m.done(stats.uploaded) : m.doneNone}</p>
          <div className="flex justify-center">{chips}</div>
          {aiStopped && <p className="mx-auto mt-4 max-w-md text-sm text-soft">{m.aiStopped}</p>}
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            {stats.uploaded > 0 && (
              <Link href="/inbox" className="btn-primary rounded-full px-7 py-3 font-medium">
                {m.review}
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                setStage("choose");
                setStats(EMPTY);
              }}
              className="rounded-full px-6 py-3 font-medium ring-1 ring-line hover:ring-ink/30"
            >
              {m.more}
            </button>
          </div>
        </section>
      )}

      <section className="mt-12">
        <h2 className="text-xl font-semibold tracking-tight">{m.howTitle}</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <article className="rounded-[20px] bg-card p-5 ring-1 ring-line">
            <h3 className="font-semibold">{m.phoneTitle}</h3>
            <p className="mt-1.5 text-sm text-soft">{m.phoneSteps}</p>
          </article>
          <article className="rounded-[20px] bg-card p-5 ring-1 ring-line">
            <h3 className="font-semibold">{m.computerTitle}</h3>
            <p className="mt-1.5 text-sm text-soft">{m.computerSteps}</p>
          </article>
          <article className="rounded-[20px] bg-card p-5 ring-1 ring-line">
            <h3 className="font-semibold">{m.telegramTitle}</h3>
            <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-soft marker:text-faint">
              {m.telegramSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <p className="mt-3 text-sm">{m.telegramWhy}</p>
          </article>
          <article className="rounded-[20px] bg-card p-5 ring-1 ring-line">
            <h3 className="font-semibold">{m.googleTitle}</h3>
            <p className="mt-1.5 text-sm text-soft">{m.googleSteps}</p>
            <Link href="/add?kind=google" className="mt-3 inline-block text-sm font-medium underline underline-offset-4">
              {m.googleLink}
            </Link>
          </article>
        </div>
      </section>

      <section className="mt-12 rounded-[24px] bg-raised/60 p-6">
        <h2 className="font-semibold">{m.afterTitle}</h2>
        <ol className="mt-3 space-y-2.5">
          {m.after.map((line, i) =>
            !aiOn && i === 2 ? (
              <li key={i} className="flex gap-3 text-sm text-soft">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-card text-xs font-semibold tabular-nums ring-1 ring-line">{i + 1}</span>
                {m.afterNoAi}
              </li>
            ) : (
              <li key={i} className="flex gap-3 text-sm">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-card text-xs font-semibold tabular-nums ring-1 ring-line">{i + 1}</span>
                {line}
              </li>
            ),
          )}
        </ol>
      </section>
    </div>
  );
}
