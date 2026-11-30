"use client";

import { useState, useTransition } from "react";
import { addNote } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

export function WallComposer({ lang }: { lang: Lang }) {
  const t = MESSAGES[lang];
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const value = text.trim();
        if (!value) return;
        start(async () => {
          const result = await addNote(value);
          if (result.ok) setText("");
        });
      }}
      className="rounded-[20px] bg-card p-3 ring-1 ring-line focus-within:ring-ink/40"
    >
      <textarea dir="auto"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={t.wall.placeholder}
        rows={3}
        maxLength={4000}
        className="words w-full resize-none bg-transparent px-2 py-1.5 text-lg outline-none placeholder:text-faint"
      />
      <div className="flex justify-end">
        <button type="submit" disabled={pending || !text.trim()} className="btn-primary rounded-full px-5 py-2 text-sm font-medium disabled:opacity-40">
          {t.wall.post}
        </button>
      </div>
    </form>
  );
}
