"use client";

import { addToInbox, knownFingerprints } from "@/app/import-actions";
import { prepareUploads, uploadMode } from "@/app/actions";
import { dateFromFileName, looksLikeScreenshot } from "@/lib/import/filename-date";
import { isDuplicate, isMeaningful } from "@/lib/import/phash";
import { fileFingerprint, fingerprints, isPhotoFile, type PickedFile } from "@/lib/import/phash-browser";
import { exportPath, isTelegramExtra, readTelegramExport, type ChatPhoto } from "@/lib/import/telegram";
import { chatPhotosFromHtml, htmlPagesInOrder, readTelegramHtml } from "@/lib/import/telegram-html";
import { clipTarget, isClipFile, pairClips, VIDEO_MAX_BYTES, videoTarget } from "@/lib/import/live-pairs";
import { bigAsker, preparePhoto, prepareVideo, uploadFile, type PreparedVideo } from "@/components/add/photo-files";

export type PhotoStats = { found: number; duplicates: number; unreadable: number; heic: number; fromChat: number; clips: number; videos: number; uploaded: number; toUpload: number };
export const EMPTY_STATS: PhotoStats = { found: 0, duplicates: 0, unreadable: 0, heic: 0, fromChat: 0, clips: 0, videos: 0, uploaded: 0, toUpload: 0 };
const CHUNK = 6;

/**
 * Many photos and videos at once, into the bringer's "To review" (step 1, components/import/Steps.tsx):
 * each is read and made small here, skipped when it is already in the place, and uploaded. From a
 * Telegram export (or a chat already read, `chatPhotos`), each gets the time it was sent and the
 * words sent with it. Used by the photo import and by "Bring it all in" on the chat page.
 */
export async function bringPhotos(
  picked: PickedFile[],
  options: {
    chatPhotos?: ChatPhoto[];
    source?: "files" | "folder" | "telegram" | "whatsapp";
    onStats: (stats: PhotoStats, phase: "reading" | "uploading") => void;
    /** Asked once when a photo's high-quality copy is unusually big (components/add/photo-files.ts); without it, kept. */
    bigQuestion?: (mb: number) => string;
  },
): Promise<PhotoStats> {
  const counts: PhotoStats = { ...EMPTY_STATS };
  const keepBig = options.bigQuestion ? bigAsker(options.bigQuestion) : () => {};
  const show = () => options.onStats({ ...counts }, phase);
  let phase: "reading" | "uploading" = "reading";

  // A Telegram export: its result.json says when each photo was sent and with which words.
  const json = options.chatPhotos ? undefined : picked.find((item) => /(^|\/)result\.json$/i.test(item.path));
  const chat = new Map<string, ChatPhoto>();
  // A chat already read (components/import/ChatImport.tsx): each photo's time and words, from any app.
  for (const photo of options.chatPhotos ?? []) {
    chat.set(photo.path, photo);
    chat.set(photo.path.split("/").pop()!, photo);
  }
  if (json) {
    for (const photo of readTelegramExport(await json.file.text())) {
      chat.set(photo.path, photo);
      chat.set(photo.path.split("/").pop()!, photo);
    }
  }
  // Telegram's HTML export (Telegram for macOS writes only this): each photo and video with its time and words.
  const pages = json || options.chatPhotos ? [] : htmlPagesInOrder(picked);
  if (pages.length) {
    for (const photo of chatPhotosFromHtml(readTelegramHtml(await Promise.all(pages.map((page) => page.file.text()))))) {
      chat.set(photo.path, photo);
      chat.set(photo.path.split("/").pop()!, photo);
    }
  }
  const source = options.source ?? (json || pages.length ? "telegram" : picked.some((item) => item.path.includes("/")) ? "folder" : "files");
  // From a Telegram export, only what was sent: not its previews, link pictures and icons.
  if (source === "telegram") picked = picked.filter((item) => !isTelegramExtra(item.path));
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

  // The marks of what this import has taken so far: a second copy inside the same import is skipped
  // here; copies of what is already in the place are found by the server, a batch at a time (send).
  const known: string[] = [];
  const mode = await uploadMode();
  let batch: {
    picked: PickedFile;
    prepared: Awaited<ReturnType<typeof preparePhoto>>;
    hash: string | null;
    marks: string[];
    entry: ChatPhoto | undefined;
    clip: File | null;
    video: { file: File; duration: number } | null;
  }[] = [];

  const send = async () => {
    if (batch.length === 0) return;
    // Already in the place (or waiting in someone's "To review"): the server says which marks it knows.
    const copies = new Set(await knownFingerprints(batch.flatMap((item) => item.marks)).catch(() => [] as string[]));
    if (copies.size) {
      const before = batch.length;
      batch = batch.filter((item) => !item.marks.some((mark) => copies.has(mark)));
      counts.duplicates += before - batch.length;
      counts.toUpload -= before - batch.length;
      show();
      if (batch.length === 0) return;
    }
    phase = "uploading";
    show();
    const slots = await prepareUploads(batch.length);
    const items = [];
    for (const [i, item] of batch.entries()) {
      const slot = slots[i];
      await uploadFile(slot.full, item.prepared.full, mode);
      await uploadFile(slot.thumb, item.prepared.thumb, mode);
      // The photo in high quality, for downloading; without it the photo is still whole.
      let bestPath: string | null = null;
      if (item.prepared.best) {
        try {
          await uploadFile(`m/${slot.id}/best.jpg`, item.prepared.best, mode);
          bestPath = `m/${slot.id}/best.jpg`;
        } catch {
          bestPath = null;
        }
      }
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
        bestPath,
        kind: videoPath ? ("video" as const) : ("photo" as const),
        videoPath,
        duration: item.video ? item.video.duration : null,
        width: item.prepared.width,
        height: item.prepared.height,
        bytes: item.prepared.full.size + (bestPath && item.prepared.best ? item.prepared.best.size : 0) + (clipPath && item.clip ? item.clip.size : 0) + (videoPath && item.video ? item.video.file.size : 0),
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
    phase = "reading";
  };

  for (const { item, video } of all) {
    let prepared;
    try {
      prepared = video ? await prepareVideo(item.file) : await preparePhoto(item.file);
      keepBig(prepared);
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
    batch.push({ picked: item, prepared, hash, marks, entry, clip, video: kept });
    if (batch.length >= CHUNK) await send();
  }
  await send();  return counts;
}
