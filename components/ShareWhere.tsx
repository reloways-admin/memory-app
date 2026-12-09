"use client";

import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/**
 * Sharing, while the place has the selection on (lib/calm.ts): for everyone (the selection) or
 * personal (the personal area: the sharer, admins and whoever sees everything). Words go straight
 * in, and an admin's photos too; anyone else's photos, videos and voices wait for an admin.
 */
export function ShareWhere({
  lang,
  value,
  onChange,
  writing = false,
  admin = false,
  allHelp,
}: {
  lang: Lang;
  value: "all" | "personal";
  onChange: (value: "all" | "personal") => void;
  /** Words (a note, a story): they go in for everyone straight away. */
  writing?: boolean;
  admin?: boolean;
  /** What "for everyone" means here, when the place it goes to says otherwise (a comment on a photo not in the selection). */
  allHelp?: string;
}) {
  const t = MESSAGES[lang].calm;
  const help = value === "personal" ? t.sharePersonalHelp : (allHelp ?? (writing || admin ? t.shareAllHelp : t.shareAllWait));
  const pill = (key: "all" | "personal", label: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={value === key}
      onClick={() => onChange(key)}
      className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${value === key ? "bg-ink text-paper" : "text-soft hover:text-ink"}`}
    >
      {label}
    </button>
  );
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <div role="radiogroup" aria-label={t.shareTitle} className="inline-flex rounded-full bg-raised p-1 ring-1 ring-line">
        {pill("all", t.shareAll)}
        {pill("personal", t.sharePersonal)}
      </div>
      <p className="min-w-0 flex-1 basis-52 text-xs leading-snug text-soft">{help}</p>
    </div>
  );
}
