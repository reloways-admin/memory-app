"use client";

import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

export type Visibility = "private" | "chosen" | "all";
export type AccessValue = { visibility: Visibility; chosen: string[] };

/**
 * Who sees a slideshow, for its maker only: nobody else while it is being prepared, the members
 * they choose (who may also work on it), or everyone. One line among the editor's settings, saved
 * with the slideshow's own «לשמור» (components/shows/ShowEditor.tsx, setShowAccess).
 */
export function ShowAccess({
  lang,
  value,
  members,
  onChange,
}: {
  lang: Lang;
  value: AccessValue;
  members: { id: string; name: string }[];
  onChange: (value: AccessValue) => void;
}) {
  const a = MESSAGES[lang].shows.access;
  const help = value.visibility === "private" ? a.privateHelp : value.visibility === "chosen" ? a.chosenHelp : a.allHelp;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
        <label className="flex min-w-0 max-w-full items-center gap-2">
          <span className="whitespace-nowrap text-soft">{a.title}</span>
          {/* Held to the card's width: a long choice (in German) shortens in the box, never widens the card. */}
          <select
            value={value.visibility}
            onChange={(event) => onChange({ ...value, visibility: event.target.value as Visibility })}
            className="field min-w-0 max-w-full truncate py-1.5 text-sm"
            style={{ width: "auto" }}
          >
            {(["private", "chosen", "all"] as Visibility[]).map((key) => (
              <option key={key} value={key}>
                {a[key]}
              </option>
            ))}
          </select>
        </label>
        <span className="text-xs text-faint">{help}</span>
      </div>
      {value.visibility === "chosen" &&
        (members.length === 0 ? (
          <p className="text-sm text-soft">{a.none}</p>
        ) : (
          <div role="group" aria-label={a.choose} className="flex flex-wrap gap-1.5">
            {members.map((member) => {
              const on = value.chosen.includes(member.id);
              return (
                <button
                  key={member.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChange({ ...value, chosen: on ? value.chosen.filter((id) => id !== member.id) : [...value.chosen, member.id] })}
                  className={`rounded-full px-3 py-1.5 text-sm ${on ? "bg-ink text-paper" : "bg-raised text-ink ring-1 ring-line hover:ring-ink/40"}`}
                >
                  <bdi>{member.name}</bdi>
                </button>
              );
            })}
          </div>
        ))}
    </div>
  );
}
