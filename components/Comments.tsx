"use client";

import { useOptimistic, useState, useTransition } from "react";
import { useDraft } from "@/lib/use-draft";
import { addComment, deleteComment, editComment, toggleCommentHeart } from "@/app/actions";
import { SITE_TIME_ZONE, type Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { Translatable } from "./Translate";
import { Avatar } from "./Avatar";
import { ShareWhere } from "./ShareWhere";
import { HeartIcon } from "./Icons";

type Note = {
  id: string;
  text: string;
  createdAt: string;
  editedAt?: string | null;
  memberId: string | null;
  memberName: string | null;
  memberFace: string | null;
  /** Written as personal: only in the personal area (lib/calm.ts). */
  personal?: boolean;
  /** Who left a heart on it: names, never a count. */
  hearts?: { id: string; name: string }[];
};

const LOCALE: Record<Lang, string> = { he: "he-IL", de: "de-DE", en: "en-GB" };
/** How many of the newest comments show at first; the earlier ones are one tap away. */
const SHOWN = 3;

export function Comments({
  memoryId,
  viewer,
  admin,
  lang,
  canTranslate = false,
  kept,
  comments,
  labels,
  choice = false,
  where = "all",
}: {
  memoryId: string;
  viewer: { id: string; name: string; face: string | null };
  admin: boolean;
  lang: Lang;
  /** While the place has the selection on: for everyone or personal (components/ShareWhere.tsx). */
  choice?: boolean;
  /**
   * Where the memory is now (lib/calm.ts: whereNow). A comment "for everyone" reaches only those who
   * see the memory: in the selection only once the memory is there.
   */
  where?: "all" | "waiting" | "personal" | "only";
  canTranslate?: boolean;
  kept?: Record<string, string>;
  comments: Note[];
  labels: { title: string; placeholder: string; send: string; remove: string };
}) {
  const t = MESSAGES[lang];
  const [text, setText, clearText] = useDraft(`comment:${memoryId}`, "");
  const [pending, start] = useTransition();
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [shareTo, setShareTo] = useState<"all" | "personal">("all");
  const allHelp =
    where === "personal" ? t.calm.commentAllPersonal : where === "waiting" ? t.calm.commentAllWaiting : where === "only" ? t.calm.commentAllOnly : undefined;
  const when = new Intl.DateTimeFormat(LOCALE[lang], { timeZone: SITE_TIME_ZONE, day: "numeric", month: "short", year: "numeric" });
  const hidden = all ? 0 : Math.max(0, comments.length - SHOWN);
  const shown = comments.slice(hidden);

  const save = () => {
    if (!editing) return;
    const value = editing.text.trim();
    if (!value) return;
    start(async () => {
      const result = await editComment(editing.id, value);
      if (result.ok) setEditing(null);
    });
  };

  return (
    <section className="border-t border-line pt-6">
      <h2 className="mb-4 text-sm font-medium text-soft">{labels.title}</h2>
      {hidden > 0 && (
        <button type="button" onClick={() => setAll(true)} className="mb-5 text-sm font-semibold text-glow hover:underline">
          {t.upClose.earlierComments(hidden)}
        </button>
      )}
      {shown.length > 0 && (
        <ul className="mb-6 space-y-5">
          {shown.map((note) => {
            const own = note.memberId === viewer.id;
            if (editing?.id === note.id) {
              return (
                <li key={note.id} className="rounded-[18px] bg-card p-3.5 ring-2 ring-glow">
                  <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
                    <Avatar name={note.memberName} src={note.memberFace} size={24} />
                    {t.upClose.editing}
                  </div>
                  <textarea
                    dir="auto"
                    autoFocus
                    value={editing.text}
                    onChange={(event) => setEditing({ id: note.id, text: event.target.value })}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        event.stopPropagation();
                        setEditing(null);
                      }
                    }}
                    aria-label={t.upClose.editing}
                    rows={Math.min(8, Math.max(2, Math.ceil(editing.text.length / 48)))}
                    maxLength={4000}
                    className="words block w-full resize-none bg-transparent leading-relaxed outline-none focus-visible:outline-none"
                  />
                  <div className="mt-2 flex items-center justify-end gap-2">
                    <button type="button" onClick={() => setEditing(null)} className="rounded-full px-4 py-2 text-sm font-medium text-soft hover:text-ink">
                      {t.common.cancel}
                    </button>
                    <button
                      type="button"
                      onClick={save}
                      disabled={pending || !editing.text.trim()}
                      className="btn-primary rounded-full px-5 py-2 text-sm font-medium disabled:opacity-40"
                    >
                      {pending ? t.common.saving : t.common.save}
                    </button>
                  </div>
                </li>
              );
            }
            return (
              <li key={note.id} className="flex items-start gap-3">
                <Avatar name={note.memberName} src={note.memberFace} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <bdi className="truncate text-sm font-semibold">{note.memberName ?? "—"}</bdi>
                    <span className="shrink-0 text-xs text-faint">
                      {note.personal && <span className="me-1.5 rounded-full bg-raised px-2 py-0.5 text-[11px] font-semibold text-soft ring-1 ring-line">{t.calm.personalTag}</span>}
                      {when.format(new Date(note.createdAt))}
                      {note.editedAt && <> · {t.upClose.edited}</>}
                    </span>
                  </div>
                  <Translatable
                    lang={lang}
                    canTranslate={canTranslate}
                    kept={kept}
                    parts={[{ kind: "comment", id: note.id, text: note.text, className: "words mt-0.5 leading-relaxed" }]}
                  />
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    <SmallHeart viewer={viewer} hearts={note.hearts ?? []} labels={{ heart: t.memory.heart, remove: t.memory.removeHeart }} toggle={() => toggleCommentHeart(note.id)} />
                    {own && (
                      <button type="button" onClick={() => setEditing({ id: note.id, text: note.text })} className="font-medium text-glow hover:underline">
                        {t.common.edit}
                      </button>
                    )}
                    {(own || admin) && (
                      <button type="button" onClick={() => start(() => deleteComment(note.id))} className="text-faint hover:text-ink">
                        {labels.remove}
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {/* One card, as on the Wall: the words on top, the button inside it at the end. */}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const value = text.trim();
          if (!value) return;
          start(async () => {
            const result = await addComment(memoryId, value, choice && shareTo === "personal");
            if (result.ok) {
              clearText();
              setAll(true);
            }
          });
        }}
        className="flex items-start gap-3"
      >
        <Avatar name={viewer.name} src={viewer.face} size={36} className="mt-2" />
        <div className="min-w-0 flex-1 rounded-[20px] bg-card ring-1 ring-line transition-shadow focus-within:ring-ink/40">
          <textarea
            dir="auto"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={labels.placeholder}
            aria-label={labels.placeholder}
            rows={2}
            maxLength={4000}
            className="words block w-full resize-none bg-transparent px-4 pb-1 pt-3 leading-relaxed outline-none placeholder:text-faint"
          />
          {choice && (
            <div className="px-4 pb-1">
              <ShareWhere lang={lang} value={shareTo} onChange={setShareTo} writing allHelp={allHelp} />
            </div>
          )}
          <div className="flex justify-end px-2 pb-2">
            <button
              type="submit"
              disabled={pending || !text.trim()}
              className="btn-primary rounded-full px-5 py-2 text-sm font-medium disabled:opacity-40"
            >
              {labels.send}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}

/**
 * A small heart under a comment (or a note on the wall, or a reply under one: components/NoteReplies.tsx),
 * and the names of those who left one (as on the memory: never a count). `toggle` gives it or takes it back.
 */
export function SmallHeart({
  viewer,
  hearts,
  labels,
  toggle,
}: {
  viewer: { id: string; name: string };
  hearts: { id: string; name: string }[];
  labels: { heart: string; remove: string };
  toggle: () => Promise<unknown>;
}) {
  const [list, setList] = useOptimistic(hearts);
  const [, start] = useTransition();
  const mine = list.some((person) => person.id === viewer.id);
  return (
    <span className="inline-flex items-center gap-1.5">
      <button
        type="button"
        aria-pressed={mine}
        aria-label={mine ? labels.remove : labels.heart}
        onClick={() =>
          start(async () => {
            setList(mine ? list.filter((person) => person.id !== viewer.id) : [...list, { id: viewer.id, name: viewer.name }]);
            await toggle();
          })
        }
        className={`-m-1.5 inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors ${mine ? "text-glow" : "text-faint hover:text-ink"}`}
      >
        <HeartIcon size={15} filled={mine} />
      </button>
      {list.length > 0 && <bdi className="text-soft">{list.map((person) => person.name).join(", ")}</bdi>}
    </span>
  );
}
