"use client";

import { useState, useTransition } from "react";
import { aiDescribeMemory, deleteMemory, setCover, setHidden, setInvitePhoto } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { squareJpeg } from "@/lib/square-jpeg";

/** The quieter actions on a memory: the AI's look, the cover photo, the photo in emails, hiding, deleting. */
export function MemoryActions({
  memoryId,
  lang,
  canEdit,
  canSetCover,
  isCover,
  photoSrc,
  isInvite,
  canDescribe,
  aiNote,
  hidden = false,
  labels,
}: {
  memoryId: string;
  lang: Lang;
  canEdit: boolean;
  canSetCover: boolean;
  isCover: boolean;
  /** The photo, for admins to make the square photo in invitation emails from. */
  photoSrc: string | null;
  isInvite: boolean;
  canDescribe: boolean;
  aiNote: string | null;
  /** Hidden from the family: the note above says so and shows it again, so no "Hide" here. */
  hidden?: boolean;
  labels: {
    hide: string;
    delete: string;
    confirmDelete: string;
    setCover: string;
    isCover: string;
    setInvite: string;
    isInvite: string;
    error: string;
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
  const [inviteFailed, setInviteFailed] = useState(false);
  const [hideFailed, setHideFailed] = useState(false);

  const useForInvites = () =>
    start(async () => {
      setInviteFailed(false);
      try {
        const response = await fetch(photoSrc!);
        const form = new FormData();
        form.set("photo", await squareJpeg(await response.blob(), 512), "invite.jpg");
        if (!(await setInvitePhoto(memoryId, form)).ok) setInviteFailed(true);
      } catch {
        setInviteFailed(true);
      }
    });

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
      {(inviteFailed || hideFailed) && <p className="text-xs text-red-600">{labels.error}</p>}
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
        {canSetCover &&
          photoSrc &&
          (isInvite ? (
            <span className="text-glow">{labels.isInvite}</span>
          ) : (
            <button type="button" disabled={pending} onClick={useForInvites} className="hover:text-ink">
              {labels.setInvite}
            </button>
          ))}
        {canEdit && !hidden && (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setHideFailed(false);
                if (!(await setHidden(memoryId, true)).ok) setHideFailed(true);
              })
            }
            className="hover:text-ink"
          >
            {labels.hide}
          </button>
        )}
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
