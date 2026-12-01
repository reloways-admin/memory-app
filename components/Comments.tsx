"use client";

import { useTransition } from "react";
import { useDraft } from "@/lib/use-draft";
import { addComment, deleteComment } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { Translatable } from "./Translate";
import { Avatar } from "./Avatar";

type Note = { id: string; text: string; createdAt: string; memberId: string | null; memberName: string | null; memberFace: string | null };

const LOCALE: Record<Lang, string> = { he: "he-IL", de: "de-DE", en: "en-GB" };

export function Comments({
  memoryId,
  viewer,
  admin,
  lang,
  canTranslate = false,
  kept,
  comments,
  labels,
}: {
  memoryId: string;
  viewer: { id: string; name: string; face: string | null };
  admin: boolean;
  lang: Lang;
  canTranslate?: boolean;
  kept?: Record<string, string>;
  comments: Note[];
  labels: { title: string; placeholder: string; send: string; remove: string };
}) {
  const [text, setText, clearText] = useDraft(`comment:${memoryId}`, "");
  const [pending, start] = useTransition();
  const when = new Intl.DateTimeFormat(LOCALE[lang], { day: "numeric", month: "short", year: "numeric" });

  return (
    <section className="border-t border-line pt-6">
      <h2 className="mb-4 text-sm font-medium text-soft">{labels.title}</h2>
      {comments.length > 0 && (
        <ul className="mb-6 space-y-5">
          {comments.map((note) => (
            <li key={note.id} className="group flex items-start gap-3">
              <Avatar name={note.memberName} src={note.memberFace} size={36} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <bdi className="truncate text-sm font-semibold">{note.memberName ?? "—"}</bdi>
                  <span className="shrink-0 text-xs text-faint">{when.format(new Date(note.createdAt))}</span>
                </div>
                <Translatable
                  lang={lang}
                  canTranslate={canTranslate}
                  kept={kept}
                  parts={[{ kind: "comment", id: note.id, text: note.text, className: "words mt-0.5 leading-relaxed" }]}
                />
                {(note.memberId === viewer.id || admin) && (
                  <button
                    type="button"
                    onClick={() => start(() => deleteComment(note.id))}
                    className="mt-1 text-xs text-faint opacity-0 hover:text-ink group-hover:opacity-100 focus:opacity-100"
                  >
                    {labels.remove}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {/* One card, as on the Wall: the words on top, the button inside it at the end. */}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const value = text.trim();
          if (!value) return;
          start(async () => {
            const result = await addComment(memoryId, value);
            if (result.ok) clearText();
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
