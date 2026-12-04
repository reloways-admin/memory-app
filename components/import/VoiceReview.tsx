"use client";

import { GoesTo } from "./GoesTo";
import { useState } from "react";
import { useBusy } from "./use-busy";
import { discardVoices, ownVoiceInbox, publishVoices, titleVoice } from "@/app/voice-actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { AudioPlayer } from "../AudioPlayer";
import { Transcript } from "../Transcript";
import { transcribeVoice } from "@/app/voice-actions";
import { CheckIcon } from "../Icons";
import { Near } from "@/components/Near";

export type VoiceItem = {
  id: string;
  src: string;
  peaks: number[] | null;
  duration: number | null;
  ownVoice: boolean;
  speaker: string | null;
  chatApp: string;
  chatName: string | null;
  /** When it was sent, "YYYY-MM-DDTHH:MM:SS" by the chat's clock. */
  sentAt: string | null;
  title: string;
  transcript: string | null;
};

/**
 * Voice messages from chats, waiting only for whoever brought them: listen, give one a title if
 * you like, publish it (✓, onto the timeline on the day it was sent) or leave it out (✕, the file
 * is deleted, after asking). "Only Ruth" shows their own voice; whose voice it is can be changed.
 */
export function VoiceReview({ lang, name, items: initial, transcribeOn = false, goes }: { lang: Lang; name: string; items: VoiceItem[]; transcribeOn?: boolean; goes?: string }) {
  const t = MESSAGES[lang];
  const v = t.voiceReview;
  const [items, setItems] = useState(initial);
  const [filter, setFilter] = useState<"all" | "own" | "others">(initial.some((item) => item.ownVoice) ? "own" : "all");
  const [asking, setAsking] = useState<string | null>(null);
  const { busy, run } = useBusy();
  const [writing, setWriting] = useState(false);
  const shown = items.filter((item) => (filter === "all" ? true : filter === "own" ? item.ownVoice : !item.ownVoice));
  const labels = { play: t.voice.play, pause: t.voice.pause, cantPlay: t.voice.cantPlay, download: t.voice.download, seek: t.voice.seek };
  const day = (iso: string) => new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}Z`));
  const app = (value: string) => (value === "whatsapp" ? "WhatsApp" : value === "telegram" ? "Telegram" : value);

  function drop(ids: string[]) {
    setItems((list) => list.filter((item) => !ids.includes(item.id)));
  }
  function publish(ids: string[]) {
    if (!ids.length) return;
    run(ids, async () => {
      const result = await publishVoices(ids, Object.fromEntries(items.filter((item) => ids.includes(item.id)).map((item) => [item.id, item.title])));
      if (result.ok) {
        drop(ids);
      }
    });
  }
  function leaveOut(id: string) {
    run([id], async () => {
      const result = await discardVoices([id]);
      if (result.ok) {
        drop([id]);
        setAsking(null);
      }
    });
  }
  function setOwn(id: string, own: boolean) {
    setItems((list) => list.map((item) => (item.id === id ? { ...item, ownVoice: own } : item)));
    void ownVoiceInbox([id], own);
  }

  /** Writes down every shown message that has no words yet, one after another. */
  async function writeAll(ids: string[]) {
    setWriting(true);
    for (const id of ids) {
      const result = await transcribeVoice(id);
      if (result.ok) setItems((list) => list.map((item) => (item.id === id ? { ...item, transcript: result.text } : item)));
    }
    setWriting(false);
  }

  if (items.length === 0) return null;
  const counts = { all: items.length, own: items.filter((item) => item.ownVoice).length, others: items.filter((item) => !item.ownVoice).length };

  return (
    <section aria-labelledby="voice-review" className="mt-8 rounded-[24px] bg-card p-5 ring-1 ring-line sm:p-6">
      <h2 id="voice-review" className="text-xl font-semibold">
        {v.title}
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-soft">{v.intro}</p>
      {goes && <GoesTo text={goes} />}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <span className="text-sm text-soft">{v.filter}</span>
        {(
          [
            ["all", v.everyone],
            ["own", v.only(name)],
            ["others", v.others],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium ring-1 transition ${filter === key ? "bg-ink text-paper ring-ink" : "bg-card ring-line hover:ring-ink/30"}`}
          >
            <bdi>{label}</bdi>
            <span className="tabular-nums opacity-70">{counts[key]}</span>
          </button>
        ))}
      </div>

      {/* Drawn as they come near the screen (components/Near.tsx): a chat can bring a thousand. */}
      <ul className="mt-5 flex flex-col gap-4">
        <Near
          items={shown}
          keyOf={(item) => item.id}
          first={6}
          ghost={() => <li aria-hidden="true" className="h-[268px] sm:h-[210px]" />}
          render={(item) => (
          <li key={item.id}>
            <p className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-soft">
              {item.ownVoice && <span className="rounded-full bg-glow-soft px-2 py-0.5 font-semibold text-[#8a4b00] dark:text-glow">{t.voice.tag(name)}</span>}
              <span>{[item.sentAt ? day(item.sentAt) : null, v.from(app(item.chatApp)), item.chatName].filter(Boolean).join(" · ")}</span>
              {item.speaker && <bdi>· {v.sentBy(item.speaker)}</bdi>}
            </p>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1 rounded-[18px] p-3.5 ring-1 ring-line sm:p-4">
                <AudioPlayer
                  src={item.src}
                  peaks={item.peaks}
                  duration={item.duration}
                  own={item.ownVoice}
                  soft={item.ownVoice}
                  title={item.title || (item.ownVoice || !item.speaker ? v.untitled : v.fromWho(item.speaker))}
                  labels={labels}
                />
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 ps-[3.625rem]">
                  <input
                    defaultValue={item.title}
                    maxLength={200}
                    placeholder={v.titlePlaceholder}
                    aria-label={v.titlePlaceholder}
                    onChange={(event) => {
                      const title = event.target.value;
                      setItems((list) => list.map((other) => (other.id === item.id ? { ...other, title } : other)));
                    }}
                    // Kept when leaving the field, so it stays if the list is left and opened again.
                    onBlur={(event) => void titleVoice(item.id, event.target.value.trim())}
                    className="field min-w-0 flex-1 py-1.5 text-sm"
                  />
                  <button type="button" onClick={() => setOwn(item.id, !item.ownVoice)} className="text-xs font-medium text-soft underline underline-offset-2 hover:text-ink">
                    <bdi>{item.ownVoice ? v.markTold(name) : v.markOwn(name)}</bdi>
                  </button>
                </div>
                <div className="ps-[3.625rem]">
                  <Transcript
                    key={`${item.id}-${item.transcript ?? ""}`}
                    lang={lang}
                    target={{ kind: "voice", id: item.id }}
                    text={item.transcript}
                    canWrite={transcribeOn}
                    canEdit={false}
                    onWritten={(text) => setItems((list) => list.map((other) => (other.id === item.id ? { ...other, transcript: text } : other)))}
                  />
                </div>
              </div>
              <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setAsking(asking === item.id ? null : item.id)}
                  aria-label={v.remove}
                  title={v.remove}
                  className="grid h-11 w-11 place-items-center rounded-full bg-raised text-xl leading-none text-soft hover:text-ink"
                >
                  ×
                </button>
                <button
                  type="button"
                  onClick={() => publish([item.id])}
                  disabled={busy.has(item.id)}
                  aria-label={v.publish}
                  title={v.publish}
                  className="grid h-11 w-11 place-items-center rounded-full bg-ink text-paper hover:bg-ink/85 disabled:opacity-50"
                >
                  <CheckIcon size={20} />
                </button>
              </div>
            </div>
            {asking === item.id && (
              <div role="alert" className="mt-2 flex flex-wrap items-center gap-3 rounded-[14px] bg-red-50 px-4 py-2.5 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-200">
                <span className="flex-1">{v.removeSure}</span>
                <button type="button" onClick={() => leaveOut(item.id)} disabled={busy.has(item.id)} className="rounded-full bg-red-600 px-3.5 py-1.5 font-medium text-white hover:bg-red-700 disabled:opacity-50">
                  {v.yes}
                </button>
                <button type="button" onClick={() => setAsking(null)} className="rounded-full px-3.5 py-1.5 font-medium hover:bg-white/60 dark:hover:bg-white/10">
                  {v.no}
                </button>
              </div>
            )}
          </li>
          )}
        />
      </ul>

      <div className="mt-6 flex flex-wrap gap-2">
        {shown.length > 1 && (
          <button type="button" onClick={() => publish(shown.map((item) => item.id))} disabled={busy.size > 0 || writing} className="btn-primary rounded-full px-6 py-3 font-medium disabled:opacity-50">
            {v.publishAll(shown.length)}
          </button>
        )}
        {transcribeOn && shown.filter((item) => !item.transcript).length > 1 && (
          <button
            type="button"
            onClick={() => void writeAll(shown.filter((item) => !item.transcript).map((item) => item.id))}
            disabled={writing}
            className="rounded-full bg-card px-6 py-3 font-medium ring-1 ring-line hover:ring-ink/30 disabled:opacity-50"
          >
            {writing ? t.transcript.writing : t.transcript.writeAll(shown.filter((item) => !item.transcript).length)}
          </button>
        )}
      </div>
    </section>
  );
}
