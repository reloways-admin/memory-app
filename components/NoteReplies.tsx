"use client";

import { useState, useTransition } from "react";
import { useDraft } from "@/lib/use-draft";
import { useGrow } from "@/lib/use-grow";
import { pasteParagraphs } from "@/lib/paste-text";
import { addNoteComment, deleteNoteComment, editNoteComment, toggleNoteCommentHeart, toggleNoteHeart } from "@/app/actions";
import { SITE_TIME_ZONE, type Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import type { NoteReply, NoteThread } from "@/lib/note-replies";
import { Translatable } from "./Translate";
import { Avatar } from "./Avatar";
import { SmallHeart } from "./Comments";
import { CommentIcon } from "./Icons";

const LOCALE: Record<Lang, string> = { he: "he-IL", de: "de-DE", en: "en-GB" };
/** How many of the newest replies show under a note at first; the earlier ones are one tap away. */
const SHOWN = 2;
/** How many of a reply's newest answers show at first. */
const SHOWN_ANSWERS = 1;

type Viewer = { id: string; name: string; face: string | null };
/** Where an answer is being written: under which reply (`parentId`), to which reply or answer (`toId`). */
type Answering = { parentId: string; toId: string; start: string };

/**
 * At the foot of a note on the wall (app/wall, components/CalmHome.tsx), as on Facebook: a heart with
 * the names of those who left one, replies to the note, and under each reply its answers, one step
 * in (lib/note-replies.ts). "Reply" under a reply or an answer opens a place to write under that
 * reply; answering an answer starts with its writer's name. On the wall the places to write open on a
 * tap only, so the wall stays a wall of notes, not of empty boxes; on the note's own page and in the
 * side panel (`open`) the place to write a reply is always there, under a "Comments" title, as under
 * a story (components/Comments.tsx).
 */
export function NoteReplies({
  noteId,
  lang,
  viewer,
  admin,
  canTranslate,
  kept,
  thread,
  open: always = false,
}: {
  noteId: string;
  lang: Lang;
  viewer: Viewer;
  admin: boolean;
  canTranslate: boolean;
  kept?: Record<string, string>;
  thread: NoteThread;
  /** The note's own page or the side panel: the place to write is always open, as under a story. */
  open?: boolean;
}) {
  const t = MESSAGES[lang];
  const [text, setText, clearText] = useDraft(`noteReply:${noteId}`, "");
  const [writing, setWriting] = useState(false);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [answering, setAnswering] = useState<Answering | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  // Words not sent yet (kept on this device) keep the place to write open.
  const composing = always || writing || text.length > 0;
  const replies = thread.replies;
  const hidden = all ? 0 : Math.max(0, replies.length - SHOWN);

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
  const grow = useGrow(text);

  /** "Reply" under a reply or an answer: the place to write opens under that reply. */
  const answer = (reply: NoteReply) => {
    const parentId = reply.parentId ?? reply.id;
    // Answering an answer by someone else starts with their name, as on Facebook.
    const named = reply.parentId && reply.memberId !== viewer.id && reply.memberName ? `${reply.memberName}, ` : "";
    setAnswering({ parentId, toId: reply.id, start: named });
    setOpen((now) => new Set(now).add(parentId));
  };

  const item = (reply: NoteReply, inner: boolean) => (
    <ReplyItem
      key={reply.id}
      reply={reply}
      inner={inner}
      lang={lang}
      viewer={viewer}
      admin={admin}
      canTranslate={canTranslate}
      kept={kept}
      onAnswer={() => answer(reply)}
    />
  );

  return (
    <div className="mt-3 border-t border-ink/10 pt-2.5">
      {always && <h2 className="mb-3 mt-2 text-sm font-medium text-soft">{t.memory.comments}</h2>}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
        <SmallHeart viewer={viewer} hearts={thread.hearts} labels={{ heart: t.memory.heart, remove: t.memory.removeHeart }} toggle={() => toggleNoteHeart(noteId)} />
        {!composing && (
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

      {replies.length > hidden && (
        <ul className="mt-3 space-y-3.5">
          {replies.slice(hidden).map((reply) => {
            const answers = reply.answers;
            const shut = open.has(reply.id) ? 0 : Math.max(0, answers.length - SHOWN_ANSWERS);
            const here = answering?.parentId === reply.id ? answering : null;
            return (
              <li key={reply.id}>
                {item(reply, false)}
                {(answers.length > 0 || here) && (
                  // One step in, under the reply's words: the answers, then the place to write one.
                  <div className="ms-[38px] mt-2.5 space-y-3">
                    {shut > 0 && (
                      <button type="button" onClick={() => setOpen((now) => new Set(now).add(reply.id))} className="text-xs font-semibold text-glow hover:underline">
                        {t.wall.moreAnswers(shut)}
                      </button>
                    )}
                    {answers.slice(shut).map((one) => item(one, true))}
                    {here && (
                      <AnswerBox
                        key={here.toId}
                        noteId={noteId}
                        to={here}
                        lang={lang}
                        viewer={viewer}
                        onDone={(sent) => {
                          setAnswering(null);
                          if (sent) setOpen((now) => new Set(now).add(reply.id));
                        }}
                      />
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {composing && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
          className={always ? "mt-5 flex items-start gap-3" : "mt-3 flex items-start gap-2.5"}
        >
          <Avatar name={viewer.name} src={viewer.face} size={always ? 36 : 28} className={always ? "mt-2" : "mt-1.5"} />
          <div className={`min-w-0 flex-1 ring-1 ring-line transition-shadow focus-within:ring-ink/40 ${always ? "rounded-[20px] bg-card" : "rounded-[16px] bg-card/85"}`}>
            <textarea
              dir="auto"
              ref={grow}
              autoFocus={writing}
              value={text}
              onChange={(event) => setText(event.target.value)}
              onPaste={pasteParagraphs}
              onKeyDown={(event) => {
                if (event.key === "Escape" && !text.trim()) {
                  event.stopPropagation();
                  setWriting(false);
                }
              }}
              placeholder={always ? t.memory.writeComment : t.wall.replyPlaceholder}
              aria-label={always ? t.memory.writeComment : t.wall.replyPlaceholder}
              rows={2}
              maxLength={4000}
              className={`words block w-full resize-none bg-transparent leading-relaxed outline-none placeholder:text-faint ${always ? "px-4 pb-1 pt-3" : "px-3.5 pb-1 pt-2.5 text-[15px]"}`}
            />
            <div className="flex items-center justify-end gap-1.5 px-2 pb-2">
              {!always && (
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
              )}
              <button type="submit" disabled={pending || !text.trim()} className={`btn-primary rounded-full text-sm font-medium disabled:opacity-40 ${always ? "px-5 py-2" : "px-4 py-1.5"}`}>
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

/** A reply to the note, or (`inner`) an answer under one: smaller, one step in. */
function ReplyItem({
  reply,
  inner,
  lang,
  viewer,
  admin,
  canTranslate,
  kept,
  onAnswer,
}: {
  reply: NoteReply;
  inner: boolean;
  lang: Lang;
  viewer: Viewer;
  admin: boolean;
  canTranslate: boolean;
  kept?: Record<string, string>;
  onAnswer: () => void;
}) {
  const t = MESSAGES[lang];
  const [editing, setEditing] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const own = reply.memberId === viewer.id;
  const when = new Intl.DateTimeFormat(LOCALE[lang], { timeZone: SITE_TIME_ZONE, day: "numeric", month: "short" });

  if (editing !== null) {
    const save = () => {
      const value = editing.trim();
      if (!value) return;
      setFailed(false);
      start(async () => {
        const result = await editNoteComment(reply.id, value);
        if (result.ok) setEditing(null);
        else setFailed(true);
      });
    };
    return (
      <div className="rounded-[14px] bg-card/80 p-3 ring-2 ring-glow">
        <textarea
          dir="auto"
          autoFocus
          onFocus={(event) => event.currentTarget.setSelectionRange(event.currentTarget.value.length, event.currentTarget.value.length)}
          value={editing}
          onChange={(event) => setEditing(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              setEditing(null);
            }
          }}
          aria-label={t.upClose.editing}
          rows={Math.min(8, Math.max(2, Math.ceil(editing.length / 40)))}
          maxLength={4000}
          className="words block w-full resize-none bg-transparent text-[15px] leading-relaxed outline-none focus-visible:outline-none"
        />
        {failed && (
          <p role="alert" className="mt-1 text-xs text-red-600">
            {t.common.error}
          </p>
        )}
        <div className="mt-2 flex items-center justify-end gap-2">
          <button type="button" onClick={() => setEditing(null)} className="rounded-full px-3.5 py-1.5 text-sm font-medium text-soft hover:text-ink">
            {t.common.cancel}
          </button>
          <button type="button" onClick={save} disabled={pending || !editing.trim()} className="btn-primary rounded-full px-4 py-1.5 text-sm font-medium disabled:opacity-40">
            {pending ? t.common.saving : t.common.save}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2.5">
      <Avatar name={reply.memberName} src={reply.memberFace} size={inner ? 22 : 28} />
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
          parts={[{ kind: "note.comment", id: reply.id, text: reply.text, className: `words mt-0.5 leading-relaxed ${inner ? "text-[14.5px]" : "text-[15px]"}` }]}
        />
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-soft">
          <SmallHeart viewer={viewer} hearts={reply.hearts} labels={{ heart: t.memory.heart, remove: t.memory.removeHeart }} toggle={() => toggleNoteCommentHeart(reply.id)} />
          <button type="button" onClick={onAnswer} className="font-semibold hover:text-ink">
            {t.wall.reply}
          </button>
          {own && (
            <button type="button" onClick={() => setEditing(reply.text)} className="font-medium hover:text-ink">
              {t.common.edit}
            </button>
          )}
          {(own || admin) && (
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (!window.confirm(reply.answers.length > 0 ? t.wall.confirmDeleteWithAnswers : t.wall.confirmDeleteReply)) return;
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
    </div>
  );
}

/** The place to write an answer under a reply; it may start with the answered one's name. */
function AnswerBox({ noteId, to, lang, viewer, onDone }: { noteId: string; to: Answering; lang: Lang; viewer: Viewer; onDone: (sent: boolean) => void }) {
  const t = MESSAGES[lang];
  const [text, setText, clearText] = useDraft(`noteAnswer:${to.toId}`, to.start);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const empty = !text.trim() || text.trim() === to.start.trim();
  const send = () => {
    if (empty) return;
    setFailed(false);
    start(async () => {
      const result = await addNoteComment(noteId, text.trim(), to.toId);
      if (!result.ok) {
        setFailed(true);
        return;
      }
      clearText();
      onDone(true);
    });
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      className="flex items-start gap-2.5"
    >
      <Avatar name={viewer.name} src={viewer.face} size={22} className="mt-1.5" />
      <div className="min-w-0 flex-1">
        <div className="rounded-[14px] bg-card/85 ring-1 ring-line transition-shadow focus-within:ring-ink/40">
          <textarea
            dir="auto"
            autoFocus
            onFocus={(event) => event.currentTarget.setSelectionRange(event.currentTarget.value.length, event.currentTarget.value.length)}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape" && empty) {
                event.stopPropagation();
                clearText();
                onDone(false);
              }
            }}
            placeholder={t.wall.answerPlaceholder}
            aria-label={t.wall.answerPlaceholder}
            rows={2}
            maxLength={4000}
            className="words block w-full resize-none bg-transparent px-3 pb-1 pt-2 text-[14.5px] leading-relaxed outline-none placeholder:text-faint"
          />
          <div className="flex items-center justify-end gap-1.5 px-2 pb-2">
            <button
              type="button"
              onClick={() => {
                clearText();
                onDone(false);
              }}
              className="rounded-full px-3 py-1 text-sm font-medium text-soft hover:text-ink"
            >
              {t.common.cancel}
            </button>
            <button type="submit" disabled={pending || empty} className="btn-primary rounded-full px-4 py-1 text-sm font-medium disabled:opacity-40">
              {t.memory.send}
            </button>
          </div>
        </div>
        {failed && (
          <p role="alert" className="mt-1 text-xs text-red-600">
            {t.common.error}
          </p>
        )}
      </div>
    </form>
  );
}
