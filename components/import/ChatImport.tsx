"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { addMomentToInbox, chatReadingInfo, chatReadUntil, prepareMoments, readChatPart } from "@/app/moment-actions";
import { linesAfter } from "@/lib/chat-reading";
import { addLinkSuggestions, matchPhotos, readAroundPhotos, type PhotoMatch } from "@/app/link-actions";
import { fingerprints } from "@/lib/import/phash-browser";
import { isMeaningful } from "@/lib/import/phash";
import type { ChatMoment, ChatReading } from "@/lib/ai";
import { suggestFromChat } from "@/app/connect-actions";
import { addVoicesToInbox, knownVoiceFiles, prepareVoices } from "@/app/voice-actions";
import { uploadMode } from "@/app/actions";
import { AUDIO_TYPES, audioExtOf, type AudioExt } from "@/lib/audio";
import { fileHash, playableUrl, readSound } from "@/lib/audio-browser";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { filesFromDrop, filesFromInput, type PickedFile } from "@/lib/import/phash-browser";
import { exportPath, readTelegramVoices } from "@/lib/import/telegram";
import { chatPhotosFromHtml, htmlPagesInOrder, readTelegramHtml } from "@/lib/import/telegram-html";
import { bringPhotos } from "./bring-photos";
import { chatNameOf, readWhatsAppChat, VOICE_FILE, type ChatMessage, type ChatRead } from "@/lib/import/whatsapp";
import type { ThreadItem } from "@/lib/thread";
import { baseName, zipEntries, zipFile } from "@/lib/import/zip";
import { preparePhoto, uploadFile } from "../add/photo-files";
import { Avatar } from "../Avatar";
import { CheckIcon, PauseIcon, PlayIcon } from "../Icons";

/** A voice message found in the export, and how to open its file. */
type Voice = { key: string; file: string; ext: AudioExt; from: string; sentAt: string | null; open: () => Promise<Blob>; hash?: string };
type Chat = Omit<ChatRead, "voices"> & {
  voices: Voice[];
  openFile: (file: string) => Promise<Blob | null>;
  /** The export's photos and videos (and, from a folder, everything picked), in batches for the photo import. */
  media: () => AsyncGenerator<PickedFile[]>;
};
type Known = { by: string | null; at: string | null; mine: boolean };

const NOT_HERE = "\u0000";

/** Where the remembered person's name is in a chat name ("Ruthi", "Oma Ruth", "רות"): a guess to start from. */
function guessSender(senders: string[], names: string[]): string | null {
  const wanted = names.map((name) => name.trim().toLowerCase()).filter((name) => name.length >= 2);
  return senders.find((sender) => wanted.some((name) => sender.toLowerCase().split(/\s+/).some((part) => part.startsWith(name) || name.startsWith(part)))) ?? null;
}

/** A file's type from its name, for photos and videos taken out of a ZIP. */
function typeOf(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif", mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", "3gp": "video/3gpp" }[ext] ?? "";
}

/** The export as picked: a WhatsApp ZIP, or a folder (Telegram's, or an opened WhatsApp ZIP). */
async function readExport(picked: PickedFile[]): Promise<Chat | "not-chat"> {
  const single = picked.length === 1 ? picked[0].file : null;
  if (single && /\.zip$/i.test(single.name)) {
    const entries = await zipEntries(single);
    if (!entries) return "not-chat";
    const text = entries.find((entry) => baseName(entry.name) === "_chat.txt") ?? entries.find((entry) => /\.txt$/i.test(entry.name) && !entry.name.includes("/"));
    if (!text) return "not-chat";
    const read = readWhatsAppChat(await (await zipFile(single, text)).text(), entries.map((entry) => entry.name), chatNameOf(single.name) ?? chatNameOf(baseName(text.name)));
    if (read.messages === 0) return "not-chat";
    const byName = new Map(entries.map((entry) => [entry.name, entry]));
    const mediaEntries = entries.filter((entry) => /\.(jpe?g|png|heic|heif|webp|mp4|mov|m4v|3gp)$/i.test(entry.name));
    return {
      ...read,
      openFile: async (file) => {
        const entry = byName.get(file);
        return entry ? zipFile(single, entry) : null;
      },
      // A few files at a time, so a big ZIP is never all in memory.
      media: async function* () {
        for (let start = 0; start < mediaEntries.length; start += 30) {
          const batch: PickedFile[] = [];
          for (const entry of mediaEntries.slice(start, start + 30)) {
            const blob = await zipFile(single, entry).catch(() => null);
            if (blob) batch.push({ path: baseName(entry.name), file: new File([blob], baseName(entry.name), { type: typeOf(entry.name) }) });
          }
          yield batch;
        }
      },
      voices: read.voices.flatMap((voice, i) => {
        const entry = byName.get(voice.file);
        const ext = audioExtOf({ name: voice.file });
        return entry && ext ? [{ ...voice, key: `${i}`, ext, open: () => zipFile(single, entry, AUDIO_TYPES[ext]) }] : [];
      }),
    };
  }
  const json = picked.find((item) => baseName(item.path) === "result.json");
  if (json) {
    const read = readTelegramVoices(await json.file.text());
    const byPath = new Map(picked.map((item) => [exportPath(item.path), item.file]));
    // Some browsers give only the files' names, without their folders.
    const byBase = new Map(picked.map((item) => [baseName(item.path), item.file]));
    return {
      ...read,
      openFile: async (file) => byPath.get(file) ?? byBase.get(baseName(file)) ?? null,
      media: async function* () {
        yield picked;
      },
      voices: read.voices.flatMap((voice, i) => {
        const file = byPath.get(voice.file) ?? byBase.get(baseName(voice.file));
        const ext = audioExtOf({ name: voice.file });
        return file && ext ? [{ ...voice, key: `${i}`, ext, open: async () => file }] : [];
      }),
    };
  }
  // Telegram's HTML export (Telegram for macOS has no other): messages.html, messages2.html, …
  const pages = htmlPagesInOrder(picked);
  if (pages.length) {
    const read = readTelegramHtml(await Promise.all(pages.map((page) => page.file.text())));
    if (read.messages === 0) return "not-chat";
    const folder = pages[0].path.split("/").slice(-2, -1)[0] ?? "";
    const byPath = new Map(picked.map((item) => [exportPath(item.path), item.file]));
    const byBase = new Map(picked.map((item) => [baseName(item.path), item.file]));
    return {
      ...read,
      name: read.name ?? (/^ChatExport_(.+?)(?: \(\d+\))?$/.exec(folder)?.[1] || null),
      openFile: async (file) => byPath.get(file) ?? byBase.get(baseName(file)) ?? null,
      media: async function* () {
        yield picked;
      },
      voices: read.voices.flatMap((voice, i) => {
        const file = byPath.get(voice.file) ?? byBase.get(baseName(voice.file));
        const ext = audioExtOf({ name: voice.file });
        return file && ext ? [{ ...voice, key: `${i}`, ext, open: async () => file }] : [];
      }),
    };
  }
  const text = picked.find((item) => /(^|\/)_chat\.txt$/.test(item.path)) ?? picked.find((item) => /whatsapp.*\.txt$/i.test(baseName(item.path)));
  if (!text) return "not-chat";
  const byName = new Map(picked.filter((item) => VOICE_FILE.test(item.path)).map((item) => [baseName(item.path), item.file]));
  const anyFile = new Map(picked.map((item) => [baseName(item.path), item.file]));
  const read = readWhatsAppChat(await text.file.text(), [...anyFile.keys()], chatNameOf(baseName(text.path)));
  if (read.messages === 0) return "not-chat";
  return {
    ...read,
    openFile: async (file) => anyFile.get(baseName(file)) ?? null,
    media: async function* () {
      yield picked;
    },
    voices: read.voices.flatMap((voice, i) => {
      const file = byName.get(baseName(voice.file));
      const ext = audioExtOf({ name: voice.file });
      return file && ext ? [{ ...voice, key: `${i}`, ext, open: async () => file }] : [];
    }),
  };
}

/**
 * Bringing a chat: the WhatsApp ZIP or Telegram's folder is read here, on the device; then "who is
 * Ruth in this chat?" (the names as the chat shows them, each with "listen to one") and one door
 * for all of it (BringAll): its photos and videos, its voice messages (only theirs, or all: the
 * others' come in as told about them), what it tells about photos already here, and, with the AI,
 * its moments, places, events and yearly days. What is already here comes in once. Everything
 * waits in the bringer's own "To review"; the chat's words go only to the AI, and only when asked.
 */
export function ChatImport({ lang, name, names, viewer, aiOn }: { lang: Lang; name: string; names: string[]; viewer: string; aiOn: boolean }) {
  const t = MESSAGES[lang];
  const c = t.chat;
  const [phase, setPhase] = useState<"pick" | "reading" | "choose">("pick");
  const [problem, setProblem] = useState<string | null>(null);
  const [chat, setChat] = useState<Chat | null>(null);
  const [known, setKnown] = useState<Map<string, Known>>(new Map());
  const [who, setWho] = useState<string | null>(null);
  const [what, setWhat] = useState<"only" | "all">("only");
  const [working, setWorking] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  async function take(picked: PickedFile[]) {
    setProblem(null);
    if (picked.length === 0) return;
    setPhase("reading");
    try {
      const read = await readExport(picked);
      if (read === "not-chat") {
        setPhase("pick");
        return setProblem(c.notChat);
      }
      const hasMedia = read.all.some((message) => message.file && (message.media === "photo" || message.media === "video"));
      if (read.voices.length === 0 && !hasMedia && (!aiOn || read.all.length === 0)) {
        setPhase("pick");
        return setProblem(c.noVoices);
      }
      // Each file's fingerprint, so a voice message already here (or twice in the export) comes in once.
      for (const voice of read.voices) voice.hash = await fileHash(await voice.open());
      const found = await knownVoiceFiles([...new Set(read.voices.map((voice) => voice.hash!))]);
      setKnown(new Map(found.map((row) => [row.hash, { by: row.by, at: row.at, mine: row.mine }])));
      const senders = [...new Set(read.all.map((message) => message.from))];
      const guess = guessSender(senders, names);
      setWho(guess);
      setWhat(guess ? "only" : "all");
      setChat(read);
      setPhase("choose");
    } catch {
      setPhase("pick");
      setProblem(c.notChat);
    }
  }

  if (phase === "pick" || phase === "reading") {
    return (
      <div className="space-y-6">
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            void filesFromDrop(event.dataTransfer.items).then(take);
          }}
          className={`rounded-[24px] border-2 border-dashed p-8 text-center transition-colors sm:p-12 ${dragging ? "border-glow bg-glow-soft" : "border-line bg-card"}`}
        >
          {phase === "reading" ? (
            <p className="animate-pulse text-lg font-medium" aria-live="polite">
              {c.reading}
            </p>
          ) : (
            <>
              <p className="text-xl font-semibold">{c.drop}</p>
              <p className="mt-1 text-soft">{c.dropHelp}</p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                <button type="button" onClick={() => fileInput.current?.click()} className="btn-primary rounded-full px-6 py-3 font-medium">
                  {c.chooseFile}
                </button>
                <button type="button" onClick={() => folderInput.current?.click()} className="rounded-full bg-card px-6 py-3 font-medium ring-1 ring-line hover:ring-ink/30">
                  {c.chooseFolder}
                </button>
              </div>
              <p className="mx-auto mt-5 max-w-md text-sm text-soft">{c.local}</p>
            </>
          )}
          <input ref={fileInput} type="file" accept=".zip,application/zip" hidden onChange={(event) => void take(filesFromInput(event.target.files))} />
          <input ref={folderInput} type="file" multiple hidden {...({ webkitdirectory: "" } as Record<string, string>)} onChange={(event) => void take(filesFromInput(event.target.files))} />
        </div>
        {problem && (
          <p role="alert" className="rounded-[16px] bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {problem}
          </p>
        )}
        <p className="text-[15px] text-soft">
          <bdi>{c.everyone(name)}</bdi>
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          {[
            { title: c.whatsappTitle, steps: c.whatsappSteps },
            { title: c.telegramTitle, steps: c.telegramSteps },
          ].map((guide) => (
            <section key={guide.title} className="rounded-[20px] bg-raised/60 p-5">
              <h2 className="font-semibold">{guide.title}</h2>
              <ol className="mt-3 space-y-2.5">
                {guide.steps.map((step, index) => (
                  <li key={index} className="flex gap-3 text-[15px] leading-snug">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-card text-xs font-semibold tabular-nums ring-1 ring-line">{index + 1}</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      </div>
    );
  }

  if (!chat) return null;
  const app = chat.app === "whatsapp" ? "WhatsApp" : "Telegram";
  // Everyone who wrote: by how many voice messages, then messages, they sent.
  const counts = new Map<string, { voices: Voice[]; messages: number }>();
  for (const message of chat.all) counts.set(message.from, { voices: [], messages: (counts.get(message.from)?.messages ?? 0) + 1 });
  for (const voice of chat.voices) counts.get(voice.from)?.voices.push(voice);
  const senders = [...counts.entries()].filter(([sender]) => sender).sort((a, b) => b[1].voices.length - a[1].voices.length || b[1].messages - a[1].messages).slice(0, 12);
  const theirs = who && who !== NOT_HERE;
  const chosenVoices = what === "only" && theirs ? chat.voices.filter((voice) => voice.from === who) : chat.voices;
  // One of each file: not already here, not twice in the export.
  const seen = new Set<string>();
  const fresh = chosenVoices.filter((voice) => {
    if (!voice.hash || known.has(voice.hash) || seen.has(voice.hash)) return false;
    seen.add(voice.hash);
    return true;
  });
  const freshOnly = theirs ? new Set(chat.voices.filter((voice) => voice.from === who && voice.hash && !known.has(voice.hash)).map((voice) => voice.hash)).size : 0;
  const freshAll = new Set(chat.voices.filter((voice) => voice.hash && !known.has(voice.hash)).map((voice) => voice.hash)).size;
  const already = chosenVoices.flatMap((voice) => (voice.hash && known.has(voice.hash) ? [known.get(voice.hash)!] : []));
  const mine = already.filter((row) => row.mine).length;
  const kept = already.filter((row) => !row.mine);
  const day = (iso: string) => new Intl.DateTimeFormat(lang, { day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
  const onlyOne = kept.length > 0 && kept.every((row) => row.by === kept[0].by && row.at?.slice(0, 10) === kept[0].at?.slice(0, 10));

  return (
    <div className="space-y-5">
      <section className="rounded-[24px] bg-card p-5 ring-1 ring-line sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="text-lg font-semibold">{c.readTitle}</h2>
          <span className="text-sm text-soft">
            <bdi>{[chat.name, app].filter(Boolean).join(" · ")}</bdi>
          </span>
        </div>
        <p className="mt-1.5 text-[15px] text-soft">{c.readBody(chat.messages, chat.first ? day(chat.first) : "?", chat.last ? day(chat.last) : "?")}</p>
      </section>

      <div className={`grid items-start gap-5 ${working ? "" : "md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]"}`}>
        {!working && (
        <section key="who" className="rounded-[24px] bg-card p-5 ring-1 ring-line sm:p-6">
          <h2 className="text-xl font-semibold">{c.whoTitle(name)}</h2>
          <p className="mt-1 text-sm text-soft">{c.whoHelp}</p>
          <div role="radiogroup" aria-label={c.whoTitle(name)} className="mt-4 space-y-2.5">
            {senders.map(([sender, count]) => (
              <SenderRow
                key={sender}
                name={sender}
                count={count.voices.length ? `${c.voices(count.voices.length)} · ${c.messages(count.messages)}` : c.messages(count.messages)}
                chosen={who === sender}
                onChoose={() => (setWho(sender), setWhat(count.voices.length ? "only" : "all"))}
                sample={count.voices.length ? count.voices.reduce((a, b) => ((a.sentAt ?? "") > (b.sentAt ?? "") ? a : b)) : null}
                labels={{ listen: c.listen, pause: t.voice.pause }}
              />
            ))}
            <button
              type="button"
              role="radio"
              aria-checked={who === NOT_HERE}
              onClick={() => (setWho(NOT_HERE), setWhat("all"))}
              className={`flex w-full items-start gap-3 rounded-[18px] border-2 border-dashed p-3.5 text-start transition ${who === NOT_HERE ? "border-ink" : "border-line hover:border-ink/30"}`}
            >
              <Radio on={who === NOT_HERE} />
              <span>
                <span className="block font-medium">
                  <bdi>{c.notHere(name)}</bdi>
                </span>
                <span className="block text-sm text-soft">{c.notHereHelp(name)}</span>
              </span>
            </button>
          </div>
        </section>
        )}

        <BringAll
          key="door"
          lang={lang}
          name={name}
          chat={chat}
          who={who}
          theirs={!!theirs}
          what={what}
          setWhat={setWhat}
          fresh={fresh}
          freshOnly={freshOnly}
          freshAll={freshAll}
          alreadyNote={
            kept.length > 0 || mine > 0
              ? [kept.length > 0 ? (onlyOne && kept[0].by && kept[0].at ? c.alreadyBy(kept.length, kept[0].by, day(kept[0].at)) : c.alreadyMany(kept.length)) : "", mine > 0 ? c.alreadyMine(mine) : ""].filter(Boolean).join(" ")
              : null
          }
          viewer={viewer}
          aiOn={aiOn}
          onWorking={setWorking}
          onAnother={() => (setChat(null), setPhase("pick"))}
        />
      </div>
    </div>
  );
}

function Radio({ on }: { on: boolean }) {
  return (
    <span aria-hidden="true" className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${on ? "border-ink" : "border-ink/30"}`}>
      {on && <span className="h-2.5 w-2.5 rounded-full bg-ink" />}
    </span>
  );
}

function Choice({ on, onChoose, title, body }: { on: boolean; onChoose: () => void; title: string; body: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onChoose}
      className={`flex w-full items-start gap-3 rounded-[18px] p-3.5 text-start ring-2 transition ${on ? "ring-ink" : "ring-line hover:ring-ink/30"}`}
    >
      <Radio on={on} />
      <span>
        <span className="block font-medium">
          <bdi>{title}</bdi>
        </span>
        <span className="block text-sm text-soft">{body}</span>
      </span>
    </button>
  );
}

/** One name in the chat: choosing it, and hearing one of its voice messages to be sure. */
function SenderRow({
  name,
  count,
  chosen,
  onChoose,
  sample,
  labels,
}: {
  name: string;
  count: string;
  chosen: boolean;
  onChoose: () => void;
  sample: Voice | null;
  labels: { listen: string; pause: string };
}) {
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => {
    audio.current?.pause();
    if (audio.current?.src.startsWith("blob:")) URL.revokeObjectURL(audio.current.src);
  }, []);

  async function listen() {
    if (playing) {
      audio.current?.pause();
      return;
    }
    if (!sample) return;
    if (!audio.current) {
      const url = await playableUrl(await sample.open(), AUDIO_TYPES[sample.ext]);
      if (!url) return;
      audio.current = new Audio(url);
      audio.current.onpause = () => setPlaying(false);
      audio.current.onended = () => setPlaying(false);
      audio.current.onplay = () => setPlaying(true);
    }
    void audio.current.play().catch(() => setPlaying(false));
  }

  return (
    <div className={`flex items-center gap-3 rounded-[18px] p-3.5 ring-2 transition ${chosen ? "ring-ink" : "ring-line"}`}>
      <button type="button" role="radio" aria-checked={chosen} onClick={onChoose} className="flex min-w-0 flex-1 items-center gap-3 text-start">
        <Radio on={chosen} />
        <Avatar name={name} src={null} size={36} />
        <span className="min-w-0">
          <bdi className="block truncate font-medium">{name}</bdi>
          <span className="block text-sm text-soft">{count}</span>
        </span>
      </button>
      {sample && (
        <button type="button" onClick={() => void listen()} className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium text-soft hover:bg-raised hover:text-ink">
          {playing ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
          <span className="hidden sm:inline">{playing ? labels.pause : labels.listen}</span>
        </button>
      )}
    </div>
  );
}

/** How much chat goes to the AI in one call: about 60,000 characters, never splitting a day if it can help it. */
const PART_CHARS = 60_000;

function partsOf(lines: ChatMessage[]): ChatMessage[][] {
  const parts: ChatMessage[][] = [];
  let current: ChatMessage[] = [];
  let size = 0;
  for (const line of lines) {
    const length = line.text.length + 40;
    const newDay = current.length > 0 && current[current.length - 1].at?.slice(0, 10) !== line.at?.slice(0, 10);
    if (current.length && (size + length > PART_CHARS || (newDay && size > PART_CHARS * 0.85))) {
      parts.push(current);
      current = [];
      size = 0;
    }
    current.push(line);
    size += length;
  }
  if (current.length) parts.push(current);
  return parts;
}

/** The picture fingerprints of these chat photos, made as the photo import makes them, and which of them are already here. */
async function findMatches(chat: Chat, photos: ChatMessage[], onProgress?: (done: number) => void): Promise<Map<number, PhotoMatch>> {
  const prints: { key: string; marks: string[] }[] = [];
  let done = 0;
  for (const message of photos) {
    const blob = message.file ? await chat.openFile(message.file).catch(() => null) : null;
    if (blob) {
      const { hash, legacy } = await fingerprints(blob);
      const marks = [hash, legacy].filter((mark, index, all): mark is string => !!mark && isMeaningful(mark) && all.indexOf(mark) === index);
      if (marks.length) prints.push({ key: String(message.i), marks });
    }
    onProgress?.(++done);
  }
  const out = new Map<number, PhotoMatch>();
  for (let start = 0; start < prints.length; start += 2000) {
    for (const match of await matchPhotos(prints.slice(start, start + 2000))) out.set(Number(match.key), match);
  }
  return out;
}

/** One line of the chat for the AI, as lib/ai/index.ts writes them; ">>>" marks the photo asked about. */
function lineFor(message: ChatMessage, mark = false): string {
  const when = message.at ? message.at.slice(0, 16).replace("T", " ") : "?";
  const carries = message.media === "photo" ? " [photo]" : message.media === "voice" ? " [voice message]" : message.media === "video" ? " [video]" : "";
  return `${mark ? ">>> " : ""}#${message.i} ${when} ${message.from}: ${message.text.replace(/\s+/g, " ").slice(0, 1200)}${carries}`;
}

type StepId = "find" | "photos" | "links" | "voices" | "read";
type StepState = { state: "waiting" | "working" | "done" | "skipped"; done: number; all: number };
type Result = { photos: number; voices: number; links: number; moments: number; places: number; events: number; yearly: number; failed: number };
const STEPS: StepId[] = ["find", "photos", "links", "voices", "read"];

/** The chat's voice messages chosen, uploaded ten at a time to the bringer's voice list in "To review". */
async function bringVoices(chat: Chat, fresh: Voice[], who: string | null, theirs: boolean, onProgress: (done: number) => void): Promise<{ brought: number; failed: number }> {
  const mode = await uploadMode();
  let done = 0;
  let failed = 0;
  for (let start = 0; start < fresh.length; start += 10) {
    const batch = fresh.slice(start, start + 10);
    const places = await prepareVoices(batch.map((voice) => voice.ext));
    if (!places) {
      failed += batch.length;
      done += batch.length;
      onProgress(done);
      continue;
    }
    const items = [];
    for (const [i, voice] of batch.entries()) {
      try {
        const blob = await voice.open();
        const sound = await readSound(blob, voice.file);
        await uploadFile(places[i].path, blob, mode, AUDIO_TYPES[voice.ext]);
        items.push({
          id: places[i].id,
          audioPath: places[i].path,
          chatApp: chat.app,
          chatName: chat.name,
          fileName: baseName(voice.file),
          bytes: blob.size,
          duration: sound?.duration ?? null,
          peaks: sound?.peaks ?? null,
          fileHash: voice.hash ?? null,
          sentAt: voice.sentAt,
          speaker: voice.from || null,
          ownVoice: theirs ? voice.from === who : false,
        });
      } catch {
        failed++;
      }
      onProgress(++done);
    }
    if (items.length && !(await addVoicesToInbox(items)).ok) failed += items.length;
  }
  return { brought: done - failed, failed };
}

/** The export's photos and videos into "To review", each with the time it was sent and the words sent with it. */
async function bringChatPhotos(chat: Chat, onProgress: (done: number, all: number) => void, bigQuestion?: (mb: number) => string): Promise<{ brought: number; failed: number }> {
  const chatPhotos = chatPhotosFromHtml(chat);
  const source = chat.app === "telegram" ? "telegram" : "whatsapp";
  const total = { uploaded: 0, toUpload: 0, unreadable: 0 };
  for await (const batch of chat.media()) {
    const before = { ...total };
    const stats = await bringPhotos(batch, {
      chatPhotos,
      source,
      bigQuestion,
      onStats: (now) => onProgress(before.uploaded + now.uploaded, before.toUpload + now.toUpload),
    });
    total.uploaded += stats.uploaded;
    total.toUpload += stats.toUpload;
    total.unreadable += stats.unreadable;
  }
  return { brought: total.uploaded, failed: total.unreadable };
}

/**
 * For the chat's photos that are already here and miss a date, words or a place: the chat's day
 * and words, or (with the AI) what the messages around them tell. Suggestions in "To review".
 */
async function suggestLinks(chat: Chat, found: Map<number, PhotoMatch>, useAi: boolean, lang: Lang, onProgress: (done: number, all: number) => void): Promise<number> {
  const missing = [...found.values()].filter((match) => match.missingDate || match.missingWords || match.missingPlace);
  const index = new Map(chat.all.map((message, position) => [message.i, position]));
  const items = missing.flatMap((match) => {
    const message = chat.all[index.get(Number(match.key)) ?? -1];
    if (!message) return [];
    const at = index.get(message.i)!;
    // Words sent with the photo, or the same sender's next or previous words within a few minutes.
    const minutes = (value: string | null) => (value ? new Date(`${value}Z`).getTime() / 60_000 : NaN);
    const near = [chat.all[at + 1], chat.all[at - 1]].find((other) => other && other.from === message.from && !other.media && other.text && Math.abs(minutes(other.at) - minutes(message.at)) <= 3);
    const caption = message.text || near?.text || "";
    const around = chat.all.slice(Math.max(0, at - 8), at + 9).map((other) => lineFor(other, other.i === message.i));
    // A year written with it or in the next few messages ("2003", "1946") says more about an older picture than the day it was sent.
    const sentYear = Number(message.at?.slice(0, 4)) || new Date().getFullYear();
    const written = [caption, ...chat.all.slice(at + 1, at + 4).map((other) => other.text)].join(" ").match(/\b(19\d{2}|20\d{2})\b/g) ?? [];
    const year = written.map(Number).find((value) => value >= 1900 && value < sentYear) ?? null;
    return [{ match, message, caption, around, year }];
  });
  onProgress(0, items.length);
  const read = new Map<string, { taken: string | null; approx: boolean; words: string; place: string | null; why: string }>();
  if (useAi) {
    for (let start = 0; start < items.length; start += 30) {
      const part = items.slice(start, start + 30);
      const answer = await readAroundPhotos(
        part.map((item) => ({ key: item.match.key, sentAt: item.message.at, sender: item.message.from, caption: item.caption.slice(0, 2000), around: item.around })),
        lang,
      ).catch(() => ({ ok: false as const, error: "" }));
      if (answer.ok) for (const photo of answer.photos) read.set(photo.key, photo);
      onProgress(Math.min(items.length, start + 30), items.length);
    }
  }
  const list = items.map(({ match, message, caption, year }) => {
    const ai = read.get(match.key) ?? (year ? { taken: String(year), approx: false, words: "", place: null, why: "" } : undefined);
    const sentDay = message.at?.slice(0, 10) ?? null;
    return {
      targetKind: match.kind,
      targetId: match.id,
      chatApp: chat.app,
      chatName: chat.name,
      sentAt: message.at && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(message.at) ? message.at : null,
      sender: message.from || null,
      // An "around" date is a guess about an older picture: the day it was sent says nothing about it.
      date: match.missingDate ? (ai?.taken ?? (match.noDate ? sentDay : null)) : null,
      approx: match.missingDate && ai?.taken ? ai.approx : false,
      dateBasis: match.missingDate ? (ai?.taken ? ("chat" as const) : match.noDate ? ("sent" as const) : null) : null,
      words: match.missingWords ? (ai?.words || caption).trim().slice(0, 2000) || null : null,
      place: match.missingPlace ? (ai?.place ?? null) : null,
      why: ai?.why || null,
    };
  });
  onProgress(items.length, items.length);
  return list.length ? (await addLinkSuggestions(list)).count : 0;
}

/** The most messages one saved moment holds (app/moment-actions.ts). */
const MOMENT_MESSAGES = 200;

/** A value one part of the work hands to another once it is ready. */
function later<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

/**
 * The AI reads the messages of the two of them, part by part (two at a time): the moments worth
 * keeping (each uploaded with its photos and voice messages), where they were on which days, the
 * events and the days that come back every year. All wait in "To review" (the yearly days on /help/days).
 * What it finds is saved part by part, in the chat's order, while it reads on: a reading that stops
 * halfway keeps all it found up to there, and the next one goes on from there (chatReadUntil).
 */
async function readMoments(
  chat: Chat,
  lines: ChatMessage[],
  who: string,
  me: string,
  lang: Lang,
  known: Map<number, PhotoMatch>,
  onProgress: (done: number, all: number) => void,
): Promise<{ moments: number; places: number; events: number; yearly: number; failed: number }> {
  const parts = partsOf(lines);
  const answers = parts.map(() => later<ChatReading | null>());
  const out = { moments: 0, places: 0, events: 0, yearly: 0, failed: 0 };
  // Reading is most of the work; saving the moments the rest.
  const all = parts.length * 2;
  let read = 0;
  let saved = 0;
  let next = 0;
  const reader = async () => {
    for (let index = next++; index < parts.length; index = next++) {
      const answer = await readChatPart(
        parts[index].map((line) => ({ i: line.i, at: line.at, from: line.from, text: line.text.slice(0, 1200), media: line.media })),
        { personChat: who, meChat: me },
        lang,
      ).catch(() => ({ ok: false as const, error: "" }));
      onProgress(++read + saved, all);
      answers[index].resolve(answer.ok ? answer : null);
    }
  };
  const reading = Promise.all([reader(), reader()]);
  let mode: "blob" | "local" | null = null;
  for (const answer of answers) {
    const found = await answer.promise;
    if (!found) out.failed++;
    else {
      try {
        const moments = [...found.moments].sort((a, b) => a.first - b.first);
        const ids = moments.length ? await prepareMoments(moments.length) : [];
        for (const [k, moment] of moments.entries()) {
          // No id, no folder of its own for its files: left out rather than saved anywhere else.
          if (!ids[k]) {
            out.failed++;
            continue;
          }
          mode ??= await uploadMode();
          const kept = await saveMoment(chat, lines, who, moment, ids[k], mode, known);
          // Not taken in is told at the end ("… could not be brought in"); nothing to keep is not.
          if (kept) out.moments++;
          else if (kept === false) out.failed++;
        }
        // Where they were on which day, the events the chat tells about, and the days that come back every year.
        if (found.places.length || found.events.length || found.yearly.length) {
          const connected = await suggestFromChat({ chatApp: chat.app, chatName: chat.name, places: found.places, events: found.events, yearly: found.yearly });
          out.places += connected.places;
          out.events += connected.events;
          out.yearly += connected.yearly;
        }
      } catch {
        out.failed++;
      }
    }
    onProgress(read + ++saved, all);
  }
  await reading;
  onProgress(all, all);
  return out;
}

/** One moment: its photos and voice messages go to m/<id>/, then it waits in "To review". Null: nothing in it to keep. */
async function saveMoment(chat: Chat, lines: ChatMessage[], who: string, moment: ChatMoment, id: string, mode: "blob" | "local", known: Map<number, PhotoMatch>): Promise<boolean | null> {
  const thread: ThreadItem[] = [];
  let photos = 0;
  let sounds = 0;
  // Within what a saved moment may hold (app/moment-actions.ts): a longer one is shortened, not lost.
  for (const message of lines.filter((line) => line.i >= moment.first && line.i <= moment.last).slice(0, MOMENT_MESSAGES)) {
    const item: ThreadItem = { at: message.at && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(message.at) ? message.at : null, from: message.from, own: message.from === who, ...(message.text ? { text: message.text.slice(0, 4000) } : {}) };
    try {
      // Photos in this moment that are already here are linked to that memory, not uploaded again.
      const same = message.media === "photo" ? known.get(message.i) : undefined;
      const blob = message.file && (message.media === "photo" || message.media === "voice") && !(same?.kind === "memory" && same.full) ? await chat.openFile(message.file) : null;
      if (same?.kind === "memory" && same.full && same.thumb) {
        item.photo = { full: same.full, thumb: same.thumb, width: same.width ?? 1200, height: same.height ?? 900, memoryId: same.id };
      } else if (blob && message.media === "photo") {
        const prepared = await preparePhoto(new File([blob], baseName(message.file!), { type: blob.type || "image/jpeg" }), { best: false });
        photos++;
        const full = `m/${id}/p${photos}-full.jpg`;
        const thumb = `m/${id}/p${photos}-thumb.jpg`;
        await uploadFile(full, prepared.full, mode);
        await uploadFile(thumb, prepared.thumb, mode);
        item.photo = { full, thumb, width: prepared.width, height: prepared.height };
      }
      const ext = message.file ? audioExtOf({ name: message.file }) : null;
      if (blob && message.media === "voice" && ext) {
        sounds++;
        const path = `m/${id}/audio-${sounds}.${ext}`;
        const sound = await readSound(blob, message.file!);
        await uploadFile(path, blob, mode, AUDIO_TYPES[ext]);
        item.audio = { path, duration: sound?.duration ?? null, peaks: sound?.peaks ?? null };
      }
    } catch {
      // A photo the browser can't open (or a failed upload): the message keeps its words.
    }
    if (item.text || item.photo || item.audio) thread.push(item);
  }
  if (thread.length === 0) return null;
  return (await addMomentToInbox({ id, chatApp: chat.app, chatName: chat.name, title: moment.title.slice(0, 200), why: moment.why ? moment.why.slice(0, 300) : moment.why, care: moment.care, thread })).ok;
}

/**
 * "Bring it all in": one door for a whole chat. The bringer ticks what to bring (all of it, to
 * start), then it runs step by step, here on the device: the chat's photos already on the site are
 * recognised; the new photos and videos come in with the time they were sent and their words; the
 * photos already here get what the chat tells about them; the voice messages; and the AI reads the
 * chat for moments, places, events and days that come back every year. Everything waits in
 * "To review" (the yearly days on /help/days), where the bringer says yes or no.
 */
function BringAll({
  lang,
  name,
  chat,
  who,
  theirs,
  what,
  setWhat,
  fresh,
  freshOnly,
  freshAll,
  alreadyNote,
  viewer,
  aiOn,
  onWorking,
  onAnother,
}: {
  lang: Lang;
  name: string;
  chat: Chat;
  who: string | null;
  theirs: boolean;
  what: "only" | "all";
  setWhat: (what: "only" | "all") => void;
  fresh: Voice[];
  freshOnly: number;
  freshAll: number;
  alreadyNote: string | null;
  viewer: string;
  aiOn: boolean;
  onWorking: (working: boolean) => void;
  onAnother: () => void;
}) {
  const t = MESSAGES[lang];
  const c = t.chat;
  const d = t.door;
  const photoMessages = useMemo(() => chat.all.filter((message) => message.media === "photo" && message.file), [chat]);
  const videoCount = useMemo(() => chat.all.filter((message) => message.media === "video" && message.file).length, [chat]);
  const others = useMemo(() => {
    const count = new Map<string, number>();
    for (const message of chat.all) if (message.from && message.from !== who) count.set(message.from, (count.get(message.from) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [chat, who]);
  const [me, setMe] = useState<string | null>(() => guessSender(others.map(([sender]) => sender), [viewer]) ?? (others.length === 1 ? others[0][0] : null));
  const lines = useMemo(() => (me && who ? chat.all.filter((message) => (message.from === who || message.from === me) && (message.text || message.media)) : []), [chat, who, me]);
  // How far this chat was read for moments before: a new reading can go on from there.
  const [until, setUntil] = useState<string | null>(null);
  const [goOn, setGoOn] = useState(true);
  const toRead = useMemo(() => linesAfter(lines, until && goOn ? until : null), [lines, until, goOn]);
  const chars = useMemo(() => toRead.reduce((sum, line) => sum + line.text.length + 40, 0), [toRead]);
  const partCount = useMemo(() => partsOf(toRead).length, [toRead]);
  const [usd, setUsd] = useState<number | null>(null);
  const [usePhotos, setUsePhotos] = useState(photoMessages.length + videoCount > 0);
  const [useVoices, setUseVoices] = useState(chat.voices.length > 0);
  const [useLinks, setUseLinks] = useState(photoMessages.length > 0);
  const [linksAi, setLinksAi] = useState(aiOn);
  const [useRead, setUseRead] = useState(aiOn);
  const [phase, setPhase] = useState<"choose" | "working" | "done">("choose");
  const [steps, setSteps] = useState<Record<StepId, StepState>>(() => Object.fromEntries(STEPS.map((id) => [id, { state: "waiting", done: 0, all: 0 }])) as Record<StepId, StepState>);
  const [result, setResult] = useState<Result>({ photos: 0, voices: 0, links: 0, moments: 0, places: 0, events: 0, yearly: 0, failed: 0 });

  useEffect(() => {
    let live = true;
    if (toRead.length) void chatReadingInfo(chars, partCount).then((info) => live && setUsd(info.usd));
    return () => {
      live = false;
    };
  }, [chars, partCount, toRead.length]);

  useEffect(() => {
    let live = true;
    void chatReadUntil(chat.app, chat.name)
      .then((at) => live && setUntil(at))
      .catch(() => {
        // Not known: the whole chat is offered, as before.
      });
    return () => {
      live = false;
    };
  }, [chat.app, chat.name]);

  // Leaving or reloading the page stops the work: the browser asks first.
  useEffect(() => {
    if (phase !== "working") return;
    const ask = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [phase]);

  const canRead = aiOn && theirs && !!who;
  const chosen: Record<StepId, boolean> = {
    photos: usePhotos && photoMessages.length + videoCount > 0,
    links: useLinks && photoMessages.length > 0,
    voices: useVoices && fresh.length > 0 && !!who,
    read: useRead && canRead && !!me && toRead.length > 0,
    find: false,
  };
  chosen.find = chosen.links || chosen.read;
  const anything = STEPS.some((id) => chosen[id]);

  async function run() {
    if (!anything) return;
    const set = (id: StepId, value: Partial<StepState>) => setSteps((all) => ({ ...all, [id]: { ...all[id], ...value } }));
    setSteps(Object.fromEntries(STEPS.map((id) => [id, { state: chosen[id] ? "waiting" : "skipped", done: 0, all: 0 }])) as Record<StepId, StepState>);
    setPhase("working");
    onWorking(true);
    const out: Result = { photos: 0, voices: 0, links: 0, moments: 0, places: 0, events: 0, yearly: 0, failed: 0 };
    let known = new Map<number, PhotoMatch>();
    const step = async (id: StepId, work: () => Promise<void>) => {
      if (!chosen[id]) return;
      set(id, { state: "working" });
      try {
        await work();
      } catch {
        out.failed++;
      }
      set(id, { state: "done" });
    };
    await step("find", async () => {
      set("find", { all: photoMessages.length });
      known = await findMatches(chat, photoMessages, (done) => set("find", { done }));
    });
    await step("photos", async () => {
      const done = await bringChatPhotos(chat, (n, all) => set("photos", { done: n, all }), t.add.bestBig);
      out.photos = done.brought;
      out.failed += done.failed;
    });
    await step("links", async () => {
      out.links = await suggestLinks(chat, known, linksAi && aiOn, lang, (n, all) => set("links", { done: n, all }));
    });
    await step("voices", async () => {
      set("voices", { all: fresh.length });
      const done = await bringVoices(chat, fresh, who, theirs, (n) => set("voices", { done: n }));
      out.voices = done.brought;
      out.failed += done.failed;
    });
    await step("read", async () => {
      const done = await readMoments(chat, toRead, who!, me!, lang, known, (n, all) => set("read", { done: n, all }));
      Object.assign(out, { moments: done.moments, places: done.places, events: done.events, yearly: done.yearly });
      out.failed += done.failed;
    });
    setResult(out);
    setPhase("done");
  }

  if (phase !== "choose") {
    const summary = phase === "done" ? (["photos", "voices", "links", "moments", "events", "places", "yearly"] as const).filter((key) => result[key] > 0).map((key) => d.summary[key](result[key])) : [];
    return (
      <section className="rounded-[24px] bg-card p-5 ring-1 ring-line sm:p-7" aria-live="polite">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          {phase === "done" && <CheckIcon size={20} className="text-glow" />}
          {phase === "done" ? (summary.length ? d.doneTitle : d.nothing) : d.title}
        </h2>
        <ol className="mt-5 space-y-3">
          {STEPS.filter((id) => steps[id].state !== "skipped").map((id) => {
            const step = steps[id];
            return (
              <li key={id} className={`rounded-[16px] px-4 py-3 ring-1 ${step.state === "working" ? "bg-glow-soft/40 ring-glow/30" : "ring-line"}`}>
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2.5 font-medium">
                    <span aria-hidden="true" className={`grid h-6 w-6 place-items-center rounded-full text-xs ${step.state === "done" ? "bg-ink text-paper" : step.state === "working" ? "bg-glow text-ink" : "bg-raised text-soft"}`}>
                      {step.state === "done" ? <CheckIcon size={14} /> : STEPS.filter((other) => steps[other].state !== "skipped").indexOf(id) + 1}
                    </span>
                    {d.steps[id]}
                  </span>
                  <span className="text-sm text-soft tabular-nums">{step.state === "working" && step.all > 0 ? d.working(step.done, step.all) : step.state === "waiting" ? d.waiting : ""}</span>
                </div>
                {step.state === "working" && step.all > 0 && (
                  <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-raised">
                    <div className="h-full rounded-full bg-glow transition-[width]" style={{ width: `${(step.done / Math.max(1, step.all)) * 100}%` }} />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        {phase === "working" && <p className="mt-4 text-sm font-medium">{d.keepOpen}</p>}
        {phase === "done" && (
          <>
            {summary.length > 0 && (
              <ul className="mt-5 list-disc space-y-1 ps-5 text-[15px] marker:text-glow">
                {summary.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
            {result.failed > 0 && <p className="mt-2 text-sm text-red-600">{d.failed(result.failed)}</p>}
            <div className="mt-6 flex flex-wrap gap-2">
              <Link href="/inbox" className="btn-primary rounded-full px-6 py-3 font-medium">
                {c.toReview}
              </Link>
              {result.yearly > 0 && (
                <Link href="/help/days" className="rounded-full bg-card px-6 py-3 font-medium ring-1 ring-line hover:ring-ink/30">
                  {t.connect.homeCta}
                </Link>
              )}
              <button type="button" onClick={() => (onWorking(false), onAnother())} className="rounded-full bg-card px-6 py-3 font-medium ring-1 ring-line hover:ring-ink/30">
                {c.another}
              </button>
            </div>
          </>
        )}
      </section>
    );
  }

  return (
    <section className="rounded-[24px] bg-card p-5 ring-1 ring-line sm:p-6">
      <h2 className="text-xl font-semibold">{d.title}</h2>
      <p className="mt-1 text-sm text-soft">
        <bdi>{d.intro(name)}</bdi>
      </p>
      <div className="mt-5 space-y-3">
        <Option on={usePhotos} disabled={photoMessages.length + videoCount === 0} onToggle={setUsePhotos} title={d.photos(photoMessages.length, videoCount)} help={d.photosHelp} />
        <Option on={useVoices} disabled={freshAll === 0} onToggle={setUseVoices} title={d.voices(fresh.length)} help={alreadyNote}>
          {theirs && chat.voices.length > 0 && (
            <div role="radiogroup" aria-label={c.whatTitle} className="mt-3 space-y-2">
              <Choice on={what === "only"} onChoose={() => setWhat("only")} title={c.onlyTheirs(name)} body={c.fresh(freshOnly)} />
              <Choice on={what === "all"} onChoose={() => setWhat("all")} title={c.all} body={`${c.fresh(freshAll)}. ${c.allHelp(name)}`} />
            </div>
          )}
        </Option>
        <Option on={useLinks} disabled={photoMessages.length === 0} onToggle={setUseLinks} title={d.links} help={d.linksHelp}>
          {aiOn && (
            <label className="mt-3 flex items-start gap-2.5 text-sm">
              <input type="checkbox" checked={linksAi} onChange={(event) => setLinksAi(event.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--ink)]" />
              <span>
                {t.links.useAi}
                <span className="mt-0.5 block text-xs text-soft">{t.links.useAiNote}</span>
              </span>
            </label>
          )}
        </Option>
        {canRead ? (
          <Option on={useRead} onToggle={setUseRead} title={d.read} help={d.readHelp(name)}>
            <h3 className="mt-3 text-sm font-semibold">{d.you}</h3>
            <div role="radiogroup" aria-label={d.you} className="mt-2 space-y-2">
              {others.map(([sender, n]) => (
                <Choice key={sender} on={me === sender} onChoose={() => setMe(sender)} title={sender} body={c.messages(n)} />
              ))}
            </div>
            {me && until && lines.length > 0 && (
              <>
                <h3 className="mt-4 text-sm font-semibold">{d.readWhich}</h3>
                <div role="radiogroup" aria-label={d.readWhich} className="mt-2 space-y-2">
                  <Choice
                    on={goOn}
                    onChoose={() => setGoOn(true)}
                    title={d.readAfter(new Intl.DateTimeFormat(lang, { day: "numeric", month: "long", year: "numeric" }).format(new Date(until)))}
                    body={d.readAfterHelp}
                  />
                  <Choice on={!goOn} onChoose={() => setGoOn(false)} title={d.readWhole} body={d.readWholeHelp} />
                </div>
              </>
            )}
            {me && lines.length > 0 && toRead.length === 0 && <p className="mt-3 text-sm">{d.readNothing}</p>}
            {me && toRead.length > 0 && (
              <p className="mt-3 text-sm">
                {t.moments.size(toRead.length)}
                {usd !== null && ` · ${t.moments.cost(new Intl.NumberFormat(lang, { style: "currency", currency: "USD", maximumFractionDigits: usd < 1 ? 2 : 0 }).format(usd))}`}
              </p>
            )}
            <p className="mt-2 rounded-[14px] bg-raised/70 px-3.5 py-2.5 text-xs text-soft">{t.moments.privacy}</p>
          </Option>
        ) : (
          !aiOn && <p className="text-sm text-soft">{t.moments.noAi}</p>
        )}
      </div>
      <button type="button" onClick={() => void run()} disabled={!who || !anything} className="btn-primary mt-5 w-full rounded-full px-6 py-3 font-medium disabled:opacity-40">
        {d.start}
      </button>
      <button type="button" onClick={onAnother} className="mt-3 w-full rounded-full px-6 py-2.5 font-medium text-soft hover:text-ink">
        {c.another}
      </button>
      <p className="mt-3 text-center text-sm text-soft">{c.waitNote}</p>
    </section>
  );
}

/** One thing to bring: a checkbox, its title and a line of help, and what to choose with it. */
function Option({ on, disabled = false, onToggle, title, help, children }: { on: boolean; disabled?: boolean; onToggle: (on: boolean) => void; title: string; help?: string | null; children?: React.ReactNode }) {
  return (
    <div className={`rounded-[18px] p-3.5 ring-2 transition ${on && !disabled ? "ring-ink" : "ring-line"} ${disabled ? "opacity-50" : ""}`}>
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" checked={on && !disabled} disabled={disabled} onChange={(event) => onToggle(event.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-[var(--ink)]" />
        <span>
          <span className="block font-medium">
            <bdi>{title}</bdi>
          </span>
          {help && <span className="block text-sm text-soft">{help}</span>}
        </span>
      </label>
      {on && !disabled && children && <div className="ps-7">{children}</div>}
    </div>
  );
}
