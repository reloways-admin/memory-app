"use client";

import { useState, useTransition } from "react";
import { aiDescribeMemory, deleteMemory, setCover } from "@/app/actions";
import type { Lang } from "@/lib/dates";

/** The quieter actions on a memory: the AI's look, the cover photo, deleting. */
export function MemoryActions({
  memoryId,
  lang,
  canEdit,
  canSetCover,
  isCover,
  canDescribe,
  aiNote,
  labels,
}: {
  memoryId: string;
  lang: Lang;
  canEdit: boolean;
  canSetCover: boolean;
  isCover: boolean;
  canDescribe: boolean;
  aiNote: string | null;
  labels: {
    delete: string;
    confirmDelete: string;
    setCover: string;
    isCover: string;
    describe: string;
    describing: string;
    aiNote: string;
    failed: string;
    suggested: string;
  };
}) {
  const [pending, start] = useTransition();
  const [describing, setDescribing] = useState(false);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  if (!canEdit && !aiNote) return null;
  return (
    <div className="space-y-3 text-sm">
      {aiNote && (
        <details className="rounded-xl border border-line bg-card/60 px-4 py-3">
          <summary className="cursor-pointer text-xs text-soft">{labels.aiNote}</summary>
          <p className="mt-2 text-soft" lang="en" dir="ltr">
            {aiNote}
          </p>
        </details>
      )}
      {suggestion && (
        <p className="rounded-xl bg-glow-soft px-4 py-3">
          <span className="block text-xs text-soft">{labels.suggested}</span>
          <span className="words">{suggestion}</span>
        </p>
      )}
      {failed && <p className="text-xs text-soft">{labels.failed}</p>}
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-soft">
        {canDescribe && (
          <button
            type="button"
            disabled={describing}
            onClick={async () => {
              setDescribing(true);
              setFailed(false);
              const result = await aiDescribeMemory(memoryId, lang);
              setDescribing(false);
              if (result.ok) setSuggestion(result.words || null);
              else setFailed(true);
            }}
            className="hover:text-ink disabled:opacity-60"
          >
            {describing ? labels.describing : labels.describe}
          </button>
        )}
        {canSetCover &&
          (isCover ? (
            <span className="text-glow">{labels.isCover}</span>
          ) : (
            <button type="button" disabled={pending} onClick={() => start(() => setCover(memoryId))} className="hover:text-ink">
              {labels.setCover}
            </button>
          ))}
        {canEdit && (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (window.confirm(labels.confirmDelete)) start(() => deleteMemory(memoryId));
            }}
            className="hover:text-red-600"
          >
            {labels.delete}
          </button>
        )}
      </div>
    </div>
  );
}
