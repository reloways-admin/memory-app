"use client";

import { useTransition } from "react";
import { deleteNote } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/** Under a note: remove it (its writer or an admin). */
export function NoteActions({
  id,
  lang,
  canDelete,
}: {
  id: string;
  lang: Lang;
  canDelete: boolean;
}) {
  const t = MESSAGES[lang];
  const [pending, start] = useTransition();
  return (
    <span className="flex items-center gap-3">
      {canDelete && (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (window.confirm(t.wall.confirmDelete)) start(() => deleteNote(id));
          }}
          className="hover:text-red-600"
        >
          {t.common.delete}
        </button>
      )}
    </span>
  );
}
