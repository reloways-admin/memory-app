"use client";

import { useState, useTransition } from "react";
import { addComment, deleteComment } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { Translatable } from "./Translate";

type Note = { id: string; text: string; createdAt: string; memberId: string | null; memberName: string | null };

const LOCALE: Record<Lang, string> = { he: "he-IL", de: "de-DE", en: "en-GB" };

export function Comments({
  memoryId,
  viewerId,
  admin,
  lang,
  canTranslate = false,
  comments,
  labels,
}: {
  memoryId: string;
  viewerId: string;
  admin: boolean;
  lang: Lang;
  canTranslate?: boolean;
  comments: Note[];
  labels: { title: string; placeholder: string; send: string; remove: string };
}) {
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const when = new Intl.DateTimeFormat(LOCALE[lang], { day: "numeric", month: "short", year: "numeric" });

  return (
    <section className="border-t border-line pt-6">
      <h2 className="mb-4 text-sm font-medium text-soft">{labels.title}</h2>
      {comments.length > 0 && (
        <ul className="mb-5 space-y-4">
          {comments.map((note) => (
            <li key={note.id} className="group">
              <div className="flex items-baseline justify-between gap-3 text-xs text-faint">
                <bdi className="font-medium text-soft">{note.memberName ?? "—"}</bdi>
                <span>{when.format(new Date(note.createdAt))}</span>
              </div>
              <Translatable
                lang={lang}
                canTranslate={canTranslate}
                parts={[{ kind: "comment", id: note.id, text: note.text, className: "words mt-1 leading-relaxed" }]}
              />
              {(note.memberId === viewerId || admin) && (
                <button
                  type="button"
                  onClick={() => start(() => deleteComment(note.id))}
                  className="mt-1 text-xs text-faint opacity-0 hover:text-ink group-hover:opacity-100 focus:opacity-100"
                >
                  {labels.remove}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const value = text.trim();
          if (!value) return;
          start(async () => {
            const result = await addComment(memoryId, value);
            if (result.ok) setText("");
          });
        }}
        className="flex items-end gap-2"
      >
        <textarea dir="auto"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={labels.placeholder}
          rows={2}
          maxLength={4000}
          className="field words resize-none leading-snug"
        />
        <button
          type="submit"
          disabled={pending || !text.trim()}
          className="btn-primary shrink-0 rounded-full px-4 py-2.5 text-sm font-medium disabled:opacity-40"
        >
          {labels.send}
        </button>
      </form>
    </section>
  );
}
