"use client";

import { useState, useTransition } from "react";
import { useDraft } from "@/lib/use-draft";
import { useGrow } from "@/lib/use-grow";
import { pasteParagraphs } from "@/lib/paste-text";
import { addNote } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { Avatar } from "./Avatar";
import { ShareWhere } from "./ShareWhere";

/**
 * Writing on the wall: one card, with my photo and name beside the button, as it will appear.
 * While the place has the selection on (`choice`), for everyone or personal (lib/calm.ts).
 */
export function WallComposer({ lang, me, choice = false }: { lang: Lang; me: { name: string; face: string | null }; choice?: boolean }) {
  const t = MESSAGES[lang];
  const [text, setText, clearText] = useDraft("wall", "");
  const grow = useGrow(text);
  const [where, setWhere] = useState<"all" | "personal">("all");
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const value = text.trim();
        if (!value) return;
        start(async () => {
          const result = await addNote(value, choice && where === "personal");
          if (result.ok) clearText();
        });
      }}
      className="rounded-[20px] bg-card p-3 ring-1 ring-line focus-within:ring-ink/40"
    >
      <textarea dir="auto"
        ref={grow}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onPaste={pasteParagraphs}
        placeholder={t.wall.placeholder}
        rows={3}
        maxLength={4000}
        className="words w-full resize-none bg-transparent px-2 py-1.5 text-lg outline-none placeholder:text-faint"
      />
      {choice && (
        <div className="px-1 pb-2">
          <ShareWhere lang={lang} value={where} onChange={setWhere} writing />
        </div>
      )}
      <div className="flex items-center justify-between gap-3 ps-1">
        <span className="flex min-w-0 items-center gap-2 text-sm text-soft">
          <Avatar name={me.name} src={me.face} size={28} />
          <bdi className="truncate">{me.name}</bdi>
        </span>
        <button type="submit" disabled={pending || !text.trim()} className="btn-primary rounded-full px-5 py-2 text-sm font-medium disabled:opacity-40">
          {t.wall.post}
        </button>
      </div>
    </form>
  );
}
