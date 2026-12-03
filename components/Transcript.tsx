"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveTranscript, transcribeMemory } from "@/app/actions";
import { transcribeVoice } from "@/app/voice-actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { Translatable } from "./Translate";
import { useReviewTranslation, Wants } from "./import/ReviewTranslation";

/**
 * "What is said": a recording's words, written down by the AI (OpenAI) at the press of a button,
 * shown as such, and correctable by whoever may edit it. A waiting voice message (`voice`) can be
 * written down too; its words go with it when it is published. A published one reads in the
 * reader's language when a translation is kept (components/Translate.tsx), its original a tap away.
 */
export function Transcript({
  lang,
  target,
  text: initial,
  canWrite,
  canEdit,
  tone = "light",
  onWritten,
  kept,
  canTranslate = false,
}: {
  lang: Lang;
  target: { kind: "memory" | "voice"; id: string };
  text: string | null;
  /** Transcription is connected and this viewer may start it. */
  canWrite: boolean;
  canEdit: boolean;
  tone?: "light" | "dark";
  onWritten?: (text: string) => void;
  /** Kept translations ("memory.transcript:<id>" → text) for the reader's language. */
  kept?: Record<string, string>;
  canTranslate?: boolean;
}) {
  const t = MESSAGES[lang].transcript;
  const review = useReviewTranslation();
  const router = useRouter();
  const [text, setText] = useState(initial);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const soft = tone === "dark" ? "text-white/65" : "text-soft";

  function write() {
    setError(null);
    start(async () => {
      const result = target.kind === "memory" ? await transcribeMemory(target.id) : await transcribeVoice(target.id);
      if (!result.ok) return setError(t.failed);
      setText(result.text);
      onWritten?.(result.text);
      if (target.kind === "memory") router.refresh();
    });
  }

  if (!text) {
    if (!canWrite) return null;
    return (
      <div className="mt-3">
        <button type="button" onClick={write} disabled={pending} className={`text-sm font-medium underline underline-offset-2 disabled:no-underline ${soft} hover:text-current`}>
          {pending ? t.writing : t.write}
        </button>
        {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mt-4">
      <p className={`text-[11px] font-semibold tracking-[0.08em] uppercase ${soft}`}>{t.title}</p>
      {draft === null && target.kind === "memory" ? (
        <Translatable
          key={text}
          lang={lang}
          canTranslate={canTranslate}
          kept={kept}
          parts={[{ kind: "memory.transcript", id: target.id, text, className: "words mt-1.5 text-[15.5px] leading-relaxed italic" }]}
        />
      ) : draft === null ? (
        <p dir="auto" className="words mt-1.5 text-[15.5px] leading-relaxed italic">
          {/* A voice message still waiting under "To review": in my language when that list's switch is on. */}
          {target.kind === "voice" && <Wants refs={[{ kind: "voice.transcript", id: target.id, text }]} />}„{target.kind === "voice" ? review.text("voice.transcript", target.id, text) : text}“
        </p>
      ) : (
        <textarea dir="auto" value={draft} onChange={(event) => setDraft(event.target.value)} rows={5} maxLength={50000} className="field mt-1.5 text-[15px] leading-relaxed text-ink" />
      )}
      <p className={`mt-1.5 flex flex-wrap items-center gap-x-3 text-xs ${soft}`}>
        <span>{t.byAi}</span>
        {canEdit && target.kind === "memory" && draft === null && (
          <button type="button" onClick={() => setDraft(text)} className="underline underline-offset-2">
            {t.edit}
          </button>
        )}
        {draft !== null && (
          <>
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  if ((await saveTranscript(target.id, draft)).ok) {
                    setText(draft.trim() || null);
                    setDraft(null);
                    router.refresh();
                  }
                })
              }
              className="font-semibold underline underline-offset-2"
            >
              {t.save}
            </button>
            <button type="button" onClick={() => setDraft(null)} className="underline underline-offset-2">
              {t.cancel}
            </button>
          </>
        )}
      </p>
    </div>
  );
}
