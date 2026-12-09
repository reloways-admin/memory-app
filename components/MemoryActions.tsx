"use client";

import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { aiDescribeMemory, deleteMemory, setCover, setHidden, setInvitePhoto } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { squareJpeg } from "@/lib/square-jpeg";

/**
 * "⋯ More", at the end of a memory's row of buttons: the actions used now and then (the cover photo,
 * the photo in emails, the AI's words, hiding, and deleting last). Each line shows only to whoever may
 * use it; with none, no button. What they did (the AI's suggestion, an error) shows under the row.
 */
export function MemoryActions({
  memoryId,
  lang,
  canEdit,
  canSetCover,
  isCover,
  photoSrc,
  isInvite,
  canDescribe,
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
  /** Hidden from the family: the note above says so and shows it again, so no "Hide" here. */
  hidden?: boolean;
  labels: {
    more: string;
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
  const [open, setOpen] = useState(false);
  // The menu opens under the button, toward the side with room (on a phone the button may sit at either edge).
  const [flip, setFlip] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const rect = menuRef.current?.getBoundingClientRect();
    if (rect && (rect.left < 8 || rect.right > window.innerWidth - 8)) setFlip((was) => !was);
  }, [open]);

  // A tap outside the menu, or Esc, closes it.
  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopImmediatePropagation();
      setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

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

  const describe = async () => {
    setDescribing(true);
    setFailed(false);
    const result = await aiDescribeMemory(memoryId, lang);
    setDescribing(false);
    if (result.ok) setSuggestion(result.words || null);
    else setFailed(true);
  };

  const showInvite = canSetCover && !!photoSrc;
  const showHide = canEdit && !hidden;
  if (!canSetCover && !canDescribe && !canEdit) return null;

  const item = "flex w-full items-center gap-3 px-4 py-2.5 text-start text-[15px] hover:bg-raised disabled:opacity-60";
  const done = "flex w-full items-center gap-2 px-4 py-2.5 text-start text-[15px] text-glow";
  // Closes the menu, then does it.
  const pick = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  const note = "basis-full text-xs";

  return (
    <>
      <div ref={box} className="relative">
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((was) => !was)}
          className="inline-flex items-center gap-1.5 rounded-full border border-line px-3.5 py-2 text-sm text-soft hover:text-ink"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="5" cy="12" r="1.8" />
            <circle cx="12" cy="12" r="1.8" />
            <circle cx="19" cy="12" r="1.8" />
          </svg>
          {labels.more}
        </button>
        {open && (
          <div
            ref={menuRef}
            role="menu"
            className={`absolute ${flip ? "start-0" : "end-0"} top-full z-30 mt-2 min-w-64 overflow-hidden rounded-[16px] bg-card py-1.5 shadow-[var(--shadow-lift)] ring-1 ring-line`}
          >
            {canSetCover &&
              (isCover ? (
                <span role="menuitem" aria-disabled="true" className={done}>
                  <span aria-hidden="true">✓</span>
                  {labels.isCover}
                </span>
              ) : (
                <button type="button" role="menuitem" disabled={pending} onClick={pick(() => start(() => setCover(memoryId)))} className={item}>
                  {labels.setCover}
                </button>
              ))}
            {showInvite &&
              (isInvite ? (
                <span role="menuitem" aria-disabled="true" className={done}>
                  <span aria-hidden="true">✓</span>
                  {labels.isInvite}
                </span>
              ) : (
                <button type="button" role="menuitem" disabled={pending} onClick={pick(useForInvites)} className={item}>
                  {labels.setInvite}
                </button>
              ))}
            {canDescribe && (
              <button type="button" role="menuitem" disabled={describing} onClick={pick(() => void describe())} className={item}>
                {labels.describe}
              </button>
            )}
            {showHide && (
              <button
                type="button"
                role="menuitem"
                disabled={pending}
                onClick={pick(() =>
                  start(async () => {
                    setHideFailed(false);
                    if (!(await setHidden(memoryId, true)).ok) setHideFailed(true);
                  }),
                )}
                className={item}
              >
                {labels.hide}
              </button>
            )}
            {canEdit && (
              <>
                {(canSetCover || canDescribe || showHide) && <div role="separator" className="my-1.5 border-t border-line" />}
                <button
                  type="button"
                  role="menuitem"
                  disabled={pending}
                  onClick={pick(() => {
                    if (window.confirm(labels.confirmDelete)) start(() => deleteMemory(memoryId));
                  })}
                  className={`${item} text-red-600`}
                >
                  {labels.delete}
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {describing && <p className={`${note} text-soft`}>{labels.describing}</p>}
      {suggestion && (
        <p className={`${note} rounded-xl bg-glow-soft px-4 py-3 text-sm`}>
          <span className="block text-xs text-soft">{labels.suggested}</span>
          <span className="words">{suggestion}</span>
        </p>
      )}
      {failed && <p className={`${note} text-soft`}>{labels.failed}</p>}
      {(inviteFailed || hideFailed) && <p className={`${note} text-red-600`}>{labels.error}</p>}
    </>
  );
}
