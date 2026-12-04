"use client";

import { GoesTo } from "./GoesTo";
import { useState } from "react";
import { useBusy } from "./use-busy";
import { discardMoments, publishMoments, titleMoment, trimMoment } from "@/app/moment-actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import type { ThreadItem } from "@/lib/thread";
import { ChatThread } from "../ChatThread";
import { CheckIcon } from "../Icons";
import { Near } from "@/components/Near";
import { useReviewTranslation, Wants } from "./ReviewTranslation";

export type MomentItem = {
  id: string;
  title: string;
  why: string | null;
  care: boolean;
  chatApp: string;
  chatName: string | null;
  sentAt: string | null;
  /** With addresses for its photos and voice messages. */
  thread: ThreadItem[];
  /** The photo beside each sender (lib/thread.ts senderFaces). */
  faces?: Record<string, string | null>;
};

/**
 * Moments the AI found in chats, waiting only for whoever brought them: read, listen, change the
 * title, take a message out (×) or the whole moment (asked first: its files are deleted), and
 * publish it (✓) onto the timeline on its day. Hard moments are marked "look first".
 */
/**
 * The space a moment takes before it is drawn (components/Near.tsx): its lines of words at a phone's
 * width and at a computer's, and its photos, as measured in the demo. Near enough; the browser keeps
 * the screen still when it is drawn.
 */
function momentGhost(item: MomentItem) {
  let narrow = 0;
  let wide = 0;
  let photos = 0;
  for (const message of item.thread) {
    if (message.photo) photos += 1;
    else {
      const length = message.audio ? 90 : Math.max(10, message.text?.length ?? 0);
      narrow += 1 + Math.ceil(length / 28);
      wide += 1 + Math.ceil(length / 60);
    }
  }
  const size = { "--narrow": narrow, "--wide": wide, "--photos": photos } as React.CSSProperties;
  return (
    <li
      aria-hidden="true"
      style={size}
      className="h-[calc(170px+var(--narrow)*21px+var(--photos)*250px)] rounded-[20px] ring-1 ring-line sm:h-[calc(158px+var(--wide)*21px+var(--photos)*200px)]"
    />
  );
}

export function MomentReview({ lang, items: initial, goes }: { lang: Lang; items: MomentItem[]; goes?: string }) {
  const tr = useReviewTranslation();
  // The AI's title as it came: only that is translated (a title being changed here may not be saved yet).
  const [titled] = useState(() => new Map(initial.map((item) => [item.id, item.title])));
  const t = MESSAGES[lang];
  const m = t.moments;
  const [items, setItems] = useState(initial);
  const [asking, setAsking] = useState<string | null>(null);
  const { busy, run } = useBusy();
  const day = (iso: string) => new Intl.DateTimeFormat(lang, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}Z`));
  const app = (value: string) => (value === "whatsapp" ? "WhatsApp" : value === "telegram" ? "Telegram" : value);

  function publish(ids: string[]) {
    run(ids, async () => {
      const result = await publishMoments(ids, Object.fromEntries(items.filter((item) => ids.includes(item.id)).map((item) => [item.id, item.title])));
      if (result.ok) {
        setItems((list) => list.filter((item) => !ids.includes(item.id)));
      }
    });
  }
  function leaveOut(id: string) {
    run([id], async () => {
      if ((await discardMoments([id])).ok) {
        setItems((list) => list.filter((item) => item.id !== id));
        setAsking(null);
      }
    });
  }
  function trim(id: string, index: number) {
    run([id], async () => {
      const result = await trimMoment(id, index);
      if (result.ok) setItems((list) => list.map((item) => (item.id === id ? { ...item, thread: item.thread.filter((_, i) => i !== index) } : item)));
    });
  }

  if (items.length === 0) return null;
  // Hard moments first, so they are looked at before anything else.
  const ordered = [...items.filter((item) => item.care), ...items.filter((item) => !item.care)];

  return (
    <section aria-labelledby="moment-review" className="mt-8 rounded-[24px] bg-card p-5 ring-1 ring-line sm:p-6">
      <h2 id="moment-review" className="text-xl font-semibold">
        {m.title}
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-soft">{m.intro}</p>
      {goes && <GoesTo text={goes} />}
      {/* Drawn as they come near the screen (components/Near.tsx). */}
      <ul className="mt-6 flex flex-col gap-6">
        <Near
          items={ordered}
          keyOf={(item) => item.id}
          size={5}
          first={3}
          ghost={momentGhost}
          render={(item) => (
          <li key={item.id} className={`rounded-[20px] p-4 ring-1 sm:p-5 ${item.care ? "ring-glow/50" : "ring-line"}`}>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-soft">
              {item.care && <span className="rounded-full bg-glow-soft px-2 py-0.5 font-semibold text-[#8a4b00] dark:text-glow">{m.lookFirst}</span>}
              <span>{[item.sentAt ? day(item.sentAt) : null, app(item.chatApp), item.chatName].filter(Boolean).join(" · ")}</span>
            </div>
            <div className="mt-2 flex items-start gap-3">
              <input
                value={item.title}
                maxLength={200}
                placeholder={m.titlePlaceholder}
                aria-label={m.titlePlaceholder}
                onChange={(event) => setItems((list) => list.map((other) => (other.id === item.id ? { ...other, title: event.target.value } : other)))}
                onBlur={(event) => void titleMoment(item.id, event.target.value.trim())}
                className="field min-w-0 flex-1 text-lg font-semibold"
              />
              <button
                type="button"
                onClick={() => setAsking(asking === item.id ? null : item.id)}
                aria-label={m.remove}
                title={m.remove}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-raised text-xl leading-none text-soft hover:text-ink"
              >
                ×
              </button>
              <button
                type="button"
                onClick={() => publish([item.id])}
                disabled={busy.has(item.id)}
                aria-label={m.publish}
                title={m.publish}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink text-paper hover:bg-ink/85 disabled:opacity-50"
              >
                <CheckIcon size={20} />
              </button>
            </div>
            <Wants
              refs={[
                { kind: "moment.title", id: item.id, text: titled.get(item.id) === item.title ? item.title : null },
                { kind: "moment.why", id: item.id, text: item.why },
                ...item.thread.map((message, index) => ({ kind: "moment.message" as const, id: `${item.id}-${index}`, text: message.text })),
              ]}
            />
            {titled.get(item.id) === item.title && tr.shown("moment.title", item.id, item.title) && (
              <p dir="auto" className="mt-1 text-sm text-soft">
                {tr.text("moment.title", item.id, item.title)}
              </p>
            )}
            {item.why && (
              <p dir="auto" className="mt-1.5 text-sm text-soft italic">
                {tr.text("moment.why", item.id, item.why)}
              </p>
            )}
            {asking === item.id && (
              <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-[14px] bg-red-50 px-4 py-2.5 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-200">
                <span className="flex-1">{m.removeSure}</span>
                <button type="button" onClick={() => leaveOut(item.id)} disabled={busy.has(item.id)} className="rounded-full bg-red-600 px-3.5 py-1.5 font-medium text-white hover:bg-red-700 disabled:opacity-50">
                  {m.yes}
                </button>
                <button type="button" onClick={() => setAsking(null)} className="rounded-full px-3.5 py-1.5 font-medium">
                  {m.no}
                </button>
              </div>
            )}
            <div className="mt-4 rounded-[16px] bg-paper p-3 sm:p-4">
              <ChatThread
                lang={lang}
                thread={tr.on ? item.thread.map((message, index) => (message.text ? { ...message, text: tr.text("moment.message", `${item.id}-${index}`, message.text) } : message)) : item.thread}
                faces={item.faces}
                onRemove={(index) => trim(item.id, index)}
              />
            </div>
          </li>
          )}
        />
      </ul>
      {items.length > 1 && (
        <button type="button" onClick={() => publish(items.map((item) => item.id))} disabled={busy.size > 0} className="btn-primary mt-6 rounded-full px-6 py-3 font-medium disabled:opacity-50">
          {m.publishAll(items.length)}
        </button>
      )}
    </section>
  );
}
