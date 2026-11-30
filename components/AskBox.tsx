"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { askQuestion } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { AskIcon } from "./Icons";

type Turn = { question: string; answer: string | null; memoryIds: string[]; failed: boolean };

/** Questions and answers about the memories; each answer links to the memories it came from. */
export function AskBox({ lang }: { lang: Lang }) {
  const t = MESSAGES[lang];
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, start] = useTransition();

  return (
    <div className="space-y-8">
      {turns.map((turn, index) => (
        <div key={index} className="space-y-3">
          <p className="font-medium">{turn.question}</p>
          {turn.answer === null && !turn.failed ? (
            <p className="flex items-center gap-2 text-sm text-soft">
              <span className="h-2 w-2 animate-pulse rounded-full bg-glow" />
              {t.ask.thinking}
            </p>
          ) : turn.failed ? (
            <p className="text-sm text-soft">{t.common.error}</p>
          ) : (
            <div className="rounded-2xl border border-line bg-card p-5">
              <p className="words text-lg leading-relaxed">{turn.answer}</p>
              {turn.memoryIds.length > 0 && (
                <div className="mt-4 border-t border-line pt-3">
                  <p className="mb-2 text-xs text-faint">{t.ask.sources}</p>
                  <div className="flex flex-wrap gap-2">
                    {turn.memoryIds.map((id, n) => (
                      <Link key={id} href={`/m/${id}`} className="rounded-full border border-line px-3 py-1 text-sm hover:border-ink">
                        {n + 1}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ))}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          const value = question.trim();
          if (!value) return;
          const index = turns.length;
          setTurns((list) => [...list, { question: value, answer: null, memoryIds: [], failed: false }]);
          setQuestion("");
          start(async () => {
            const result = await askQuestion(value, lang);
            setTurns((list) =>
              list.map((turn, n) =>
                n !== index
                  ? turn
                  : result.ok
                    ? { ...turn, answer: result.answer, memoryIds: result.memoryIds }
                    : { ...turn, failed: true },
              ),
            );
          });
        }}
        className="flex items-end gap-2"
      >
        <textarea dir="auto"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder={t.ask.placeholder}
          rows={2}
          maxLength={1000}
          className="field resize-none"
        />
        <button
          type="submit"
          disabled={pending || !question.trim()}
          className="btn-primary inline-flex shrink-0 items-center gap-1.5 rounded-full px-5 py-2.5 font-medium disabled:opacity-50"
        >
          <AskIcon size={16} />
          {t.ask.ask}
        </button>
      </form>
    </div>
  );
}
