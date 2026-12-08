"use client";

import { useState, useTransition } from "react";
import { useDraft } from "@/lib/use-draft";
import { addNoteComment, deleteNoteComment, editNoteComment, toggleNoteCommentHeart, toggleNoteHeart } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import type { NoteThread } from "@/lib/note-replies";
import { Translatable } from "./Translate";
import { Avatar } from "./Avatar";
import { SmallHeart } from "./Comments";
import { CommentIcon } from "./Icons";

const LOCALE: Record<Lang, string> = { he: "he-IL", de: "de-DE", en: "en-GB" };
/** How many of the newest replies show under a note at first; the earlier ones are one tap away. */
const SHOWN = 2;

/**
 * At the foot of a note on the wall (app/wall, components/CalmHome.tsx): a heart, with the names of
 * those who left one, and replies, as under a memory (lib/note-replies.ts). The place to write opens
 * on "Reply" only, so the wall stays a wall of notes, not of empty boxes.
 */
export function NoteReplies({
  noteId,
  lang,
  viewer,
  admin,
  canTranslate,
  kept,
  thread,
}: {
  noteId: string;
  lang: Lang;
  viewer: { id: string; name: string; face: string | null };
  admin: boolean;
  canTranslate: boolean;
  kept?: Record<string, string>;
  thread: NoteThread;
}) {
  const t = MESSAGES[lang];
  const heartLabels = { heart: t.memory.heart, remove: t.memory.removeHeart };
  const [text, setText, clearText] = useDraft(`noteReply:${noteId}`, "");
  const [writing, setWriting] = useState(false);
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  // Words not sent yet (kept on this device) keep the place to write open.
  const open = writing || text.length > 0;
  const replies = thread.replies;
  const hidden = all ? 0 : Math.max(0, replies.length - SHOWN);
  const shown = replies.slice(hidden);
  const when = new Intl.DateTimeFormat(LOCALE[lang], { day: "numeric", month: "short" });

  const send = () => {
    const value = text.trim();
    if (!value) return;
    setFailed(false);
    start(async () => {
      const result = await addNoteComment(noteId, value);
      if (!result.ok) {
        setFailed(true);
        return;
      }
      clearText();
      setWriting(false);
      setAll(true);
    });
  };

  const save = () => {
    if (!editing) return;
    const value = editing.text.trim();
    if (!value) return;
    setFailed(false);
    start(async () => {
      const result = await editNoteComment(editing.id, value);
      if (result.ok) setEditing(null);
      else setFailed(true);
    });
  };

  return (
    <div className="mt-3 border-t border-ink/10 pt-2.5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
        <SmallHeart viewer={viewer} hearts={thread.hearts} labels={heartLabels} toggle={() => toggleNoteHeart(noteId)} />
        {!open && (
          <button type="button" onClick={() => setWriting(true)} className="-my-1.5 inline-flex min-h-8 items-center gap-1.5 font-semibold text-soft hover:text-ink">
            <CommentIcon size={15} />
            {t.wall.reply}
          </button>
        )}
      </div>

      {hidden > 0 && (
        <button type="button" onClick={() => setAll(true)} className="mt-2.5 text-xs font-semibold text-glow hover:underline">
          {t.upClose.earlierComments(hidden)}
        </button>
      )}

      {shown.length > 0 && (
        <ul className="mt-3 space-y-3.5">
          {shown.map((reply) => {
            const own = reply.memberId === viewer.id;
            if (editing?.id === reply.id) {
              return (
                <li key={reply.id} className="rounded-[14px] bg-card/80 p-3 ring-2 ring-glow">
                  <textarea
                    dir="auto"
                    autoFocus
                    value={editing.text}
                    onChange={(event) => setEditing({ id: reply.id, text: event.target.value })}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        event.stopPropagation();
                        setEditing(null);
                      }
                    }}
                    aria-label={t.upClose.editing}
                    rows={Math.min(8, Math.max(2, Math.ceil(editing.text.length / 40)))}
                    maxLength={4000}
                    className="words block w-full resize-none bg-transparent text-[15px] leading-relaxed outline-none focus-visible:outline-none"
                  />
                  <div className="mt-2 flex items-center justify-end gap-2">
                    <button type="button" onClick={() => setEditing(null)} className="rounded-full px-3.5 py-1.5 text-sm font-medium text-soft hover:text-ink">
                      {t.common.cancel}
                    </button>
                    <button
                      type="button"
                      onClick={save}
                      disabled={pending || !editing.text.trim()}
                      className="btn-primary rounded-full px-4 py-1.5 text-sm font-medium disabled:opacity-40"
                    >
                      {pending ? t.common.saving : t.common.save}
                    </button>
                  </div>
                </li>
              );
            }
            return (
              <li key={reply.id} className="flex items-start gap-2.5">
                <Avatar name={reply.memberName} src={reply.memberFace} size={28} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3 text-xs">
                    <bdi className="truncate font-semibold text-ink/85">{reply.memberName ?? "—"}</bdi>
                    <span className="shrink-0 text-faint">
                      {when.format(new Date(reply.createdAt))}
                      {reply.editedAt && <> · {t.wall.edited}</>}
                    </span>
                  </div>
                  <Translatable
                    lang={lang}
                    canTranslate={canTranslate}
                    kept={kept}
                    parts={[{ kind: "note.comment", id: reply.id, text: reply.text, className: "words mt-0.5 text-[15px] leading-relaxed" }]}
                  />
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-soft">
                    <SmallHeart viewer={viewer} hearts={reply.hearts} labels={heartLabels} toggle={() => toggleNoteCommentHeart(reply.id)} />
                    {own && (
                      <button type="button" onClick={() => setEditing({ id: reply.id, text: reply.text })} className="font-medium hover:text-ink">
                        {t.common.edit}
                      </button>
                    )}
                    {(own || admin) && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => {
                          if (!window.confirm(t.wall.confirmDeleteReply)) return;
                          start(async () => {
                            await deleteNoteComment(reply.id);
                          });
                        }}
                        className="hover:text-red-600"
                      >
                        {t.common.delete}
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {open && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
          className="mt-3 flex items-start gap-2.5"
        >
          <Avatar name={viewer.name} src={viewer.face} size={28} className="mt-1.5" />
          <div className="min-w-0 flex-1 rounded-[16px] bg-card/85 ring-1 ring-line transition-shadow focus-within:ring-ink/40">
            <textarea
              dir="auto"
              autoFocus={writing}
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape" && !text.trim()) {
                  event.stopPropagation();
                  setWriting(false);
                }
              }}
              placeholder={t.wall.replyPlaceholder}
              aria-label={t.wall.replyPlaceholder}
              rows={2}
              maxLength={4000}
              className="words block w-full resize-none bg-transparent px-3.5 pb-1 pt-2.5 text-[15px] leading-relaxed outline-none placeholder:text-faint"
            />
            <div className="flex items-center justify-end gap-1.5 px-2 pb-2">
              <button
                type="button"
                onClick={() => {
                  clearText();
                  setWriting(false);
                  setFailed(false);
                }}
                className="rounded-full px-3.5 py-1.5 text-sm font-medium text-soft hover:text-ink"
              >
                {t.common.cancel}
              </button>
              <button type="submit" disabled={pending || !text.trim()} className="btn-primary rounded-full px-4 py-1.5 text-sm font-medium disabled:opacity-40">
                {t.memory.send}
              </button>
            </div>
          </div>
        </form>
      )}
      {failed && (
        <p role="alert" className="mt-2 text-xs text-red-600">
          {t.common.error}
        </p>
      )}
    </div>
  );
}
