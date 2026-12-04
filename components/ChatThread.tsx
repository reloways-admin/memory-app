"use client";

import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import type { ThreadItem } from "@/lib/thread";
import { AudioPlayer } from "./AudioPlayer";
import { Avatar } from "./Avatar";

/**
 * A moment from a chat, as it was written: the remembered person's messages on one side (warm),
 * the other's on the other, each with its time; photos as they were sent, voice messages to play
 * right there, with their words when written down. `limit` shows only the first messages.
 * `onRemove` (waiting moments only) takes a message out. `faces` (lib/thread.ts senderFaces): a
 * round photo beside the first message of each sender's turn, or their initial.
 */
export function ChatThread({
  lang,
  thread,
  limit,
  onRemove,
  size = "md",
  faces,
  total,
}: {
  lang: Lang;
  thread: ThreadItem[];
  limit?: number;
  onRemove?: (index: number) => void;
  size?: "sm" | "md";
  faces?: Record<string, string | null>;
  /** How many messages there are in all, when only the first ones were sent (lib/time-item.ts packTimeline). */
  total?: number;
}) {
  const t = MESSAGES[lang];
  const shown = limit ? thread.slice(0, limit) : thread;
  const labels = { play: t.voice.play, pause: t.voice.pause, cantPlay: t.voice.cantPlay, download: t.voice.download, seek: t.voice.seek };
  const day = (at: string) => new Intl.DateTimeFormat(lang, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${at}Z`));
  const time = (at: string) => at.slice(11, 16);
  const small = size === "sm";
  const face = small ? 24 : 32;

  return (
    <div className="space-y-1.5">
      {shown.map((item, index) => {
        // A message whose only photo is hidden from this reader (lib/page.ts threadWithUrls): nothing to show.
        if (!item.photo && !item.audio && !item.text?.trim()) return null;
        const before = shown[index - 1];
        const newDay = item.at && (!before?.at || before.at.slice(0, 10) !== item.at.slice(0, 10));
        const newSender = !before || before.from !== item.from || newDay;
        return (
          <div key={index}>
            {newDay && item.at && <p className="py-2 text-center text-[11px] font-medium text-faint">{day(item.at)}</p>}
            <div className={`group flex ${faces ? `items-start ${small ? "gap-1.5" : "gap-2"} ${item.own ? "" : "flex-row-reverse"}` : item.own ? "justify-start" : "justify-end"}`}>
              {faces &&
                (newSender ? (
                  // Level with the first bubble, below the name.
                  <Avatar name={item.from} src={faces[item.from] ?? null} size={face} className="mt-[18px]" />
                ) : (
                  <span aria-hidden="true" style={{ width: face }} className="shrink-0" />
                ))}
              <div className={`relative min-w-0 max-w-[85%] ${small ? "sm:max-w-[80%]" : "sm:max-w-[75%]"}`}>
                {newSender && (
                  <p className={`mb-0.5 px-1 text-[11px] font-semibold text-soft ${item.own ? "text-start" : "text-end"}`}>
                    <bdi>{item.from}</bdi>
                  </p>
                )}
                <div className={`overflow-hidden rounded-[18px] ${item.own ? "bg-glow-soft" : "bg-raised"} ${item.photo && !item.text ? "p-1" : small ? "px-3 py-1.5" : "px-3.5 py-2"}`}>
                  {item.photo && (
                    // A photo that is a memory of its own here opens that memory; another opens full size.
                    <a href={item.photo.memoryId ? `/m/${item.photo.memoryId}` : item.photo.full} {...(item.photo.memoryId ? {} : { target: "_blank", rel: "noopener noreferrer" })} className="block">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={small ? item.photo.thumb : item.photo.full}
                        alt=""
                        loading="lazy"
                        width={item.photo.width}
                        height={item.photo.height}
                        className={`w-auto rounded-[14px] object-cover ${small ? "max-h-40" : "max-h-80"}`}
                      />
                    </a>
                  )}
                  {item.audio && (
                    <div data-noswipe className={`${small ? "w-56" : "w-64 sm:w-72"} max-w-full py-0.5`}>
                      <AudioPlayer src={item.audio.path} peaks={item.audio.peaks} duration={item.audio.duration} own={item.own} soft={item.own} size="sm" labels={labels} />
                      {item.audio.transcript && (
                        <p dir="auto" className="mt-1.5 text-[13px] leading-snug italic text-ink/80">
                          „{item.audio.transcript}“
                        </p>
                      )}
                    </div>
                  )}
                  {item.text && (
                    <p dir="auto" className={`words whitespace-pre-line ${small ? "text-[13px] leading-snug" : "text-[15px] leading-relaxed"} ${item.photo ? "px-2.5 pb-1.5 pt-1" : ""}`}>
                      {item.text}
                    </p>
                  )}
                  {item.at && <p className={`text-[10.5px] tabular-nums text-faint ${item.own ? "text-end" : "text-start"} ${item.photo && !item.text ? "px-2 pb-0.5" : ""}`}>{time(item.at)}</p>}
                </div>
                {onRemove && thread.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemove(index)}
                    aria-label={t.moments.removeMessage}
                    title={t.moments.removeMessage}
                    className={`absolute -top-1 grid h-6 w-6 place-items-center rounded-full bg-card text-sm leading-none text-soft shadow ring-1 ring-line hover:text-ink sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 ${item.own ? "-end-2" : "-start-2"}`}
                  >
                    ×
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })}
      {limit && (total ?? thread.length) > limit && <p className="pt-1 text-center text-xs text-soft">{t.moments.more((total ?? thread.length) - limit)}</p>}
    </div>
  );
}
