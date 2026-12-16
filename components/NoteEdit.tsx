"use client";

import { createContext, useContext, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { editNote } from "@/app/actions";
import { pasteParagraphs } from "@/lib/paste-text";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

type Editing = { id: string; text: string; lang: Lang; canEdit: boolean; open: boolean; setOpen: (open: boolean) => void };

const NoteEditing = createContext<Editing | null>(null);

/**
 * A note that can be put right (app/actions.ts editNote): by its writer, or an admin. Around the
 * note's words (NoteText) and its edit button (NoteEditButton), which sit apart on the card: the
 * words on top, the button among the others at its foot.
 */
export function EditableNote({ id, text, lang, canEdit, children }: { id: string; text: string; lang: Lang; canEdit: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <NoteEditing.Provider value={{ id, text, lang, canEdit, open, setOpen }}>{children}</NoteEditing.Provider>;
}

/** The note's words as they show (translated where kept), or, while editing, the words as written to correct. */
export function NoteText({ children }: { children: ReactNode }) {
  const editing = useContext(NoteEditing);
  if (!editing?.open) return <>{children}</>;
  return <NoteEditor editing={editing} />;
}

function NoteEditor({ editing }: { editing: Editing }) {
  const t = MESSAGES[editing.lang];
  const router = useRouter();
  const [value, setValue] = useState(editing.text);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const save = () => {
    const words = value.trim();
    if (!words) return;
    start(async () => {
      const result = await editNote(editing.id, words);
      if (!result.ok) {
        setFailed(true);
        return;
      }
      editing.setOpen(false);
      router.refresh();
    });
  };
  return (
    <div className="rounded-[14px] bg-card/80 p-3 ring-2 ring-glow">
      <p className="mb-1.5 text-sm font-semibold">{t.wall.editing}</p>
      <textarea
        dir="auto"
        autoFocus
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onPaste={pasteParagraphs}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            editing.setOpen(false);
          }
        }}
        aria-label={t.wall.editing}
        rows={Math.min(14, Math.max(3, Math.ceil(value.length / 40)))}
        maxLength={4000}
        className="words block w-full resize-none bg-transparent text-base leading-relaxed outline-none focus-visible:outline-none"
      />
      <p className="mt-1.5 text-xs text-soft">{t.wall.editHelp}</p>
      {failed && (
        <p role="alert" className="mt-1.5 text-xs text-red-600">
          {t.common.error}
        </p>
      )}
      <div className="mt-2 flex items-center justify-end gap-2">
        <button type="button" onClick={() => editing.setOpen(false)} className="rounded-full px-4 py-2 text-sm font-medium text-soft hover:text-ink">
          {t.common.cancel}
        </button>
        <button type="button" onClick={save} disabled={pending || !value.trim()} className="btn-primary rounded-full px-5 py-2 text-sm font-medium disabled:opacity-40">
          {pending ? t.common.saving : t.common.save}
        </button>
      </div>
    </div>
  );
}

/** "Edit", for the note's writer or an admin; nothing for anyone else, or while editing. */
export function NoteEditButton() {
  const editing = useContext(NoteEditing);
  if (!editing?.canEdit || editing.open) return null;
  return (
    <button type="button" onClick={() => editing.setOpen(true)} className="font-medium hover:text-ink">
      {MESSAGES[editing.lang].common.edit}
    </button>
  );
}
