"use client";

import { useState } from "react";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { roleIn } from "@/lib/roles";

/**
 * Who someone is to the person remembered: groups first (family, partner, friends, work and
 * school, around us), one opens into its roles, and a tap chooses one. A chosen role stays a chip
 * (its group shows it even when closed), so it reads right in every language and places the
 * person in the tree (lib/roles.ts). Only "In my own words" opens a field to write anything else.
 * Used by the member themselves (MyRelation), when inviting (FamilyAdmin), adding (AddPersonForm)
 * and editing a card (EntityEditor).
 */
export function RelationPicker({
  lang,
  value,
  onChange,
  label,
  id,
}: {
  lang: Lang;
  value: string;
  onChange: (value: string) => void;
  label: string;
  id?: string;
}) {
  const c = MESSAGES[lang].card;
  const placeholder = MESSAGES[lang].people.relationHelp;
  // The role as this language's picker writes it ("Partner" chosen in German is "בן זוג" here).
  const options = c.groups.flatMap((group) => group.options);
  const shown = options.includes(value) ? value : roleIn(value, lang);
  const chosen = shown && options.includes(shown) ? shown : null;
  // The group that holds the chosen role, if any, starts open.
  const [open, setOpen] = useState<number | null>(() => {
    const index = c.groups.findIndex((group) => chosen !== null && group.options.includes(chosen));
    return index >= 0 ? index : null;
  });
  const [own, setOwn] = useState(() => value.trim() !== "" && !chosen);
  const [focus, setFocus] = useState(false);

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {c.groups.map((group, index) => {
          const holds = chosen !== null && group.options.includes(chosen);
          return (
            <button
              key={group.label}
              type="button"
              aria-expanded={open === index}
              onClick={() => setOpen(open === index ? null : index)}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium ring-1 transition-colors ${
                open === index ? "bg-ink text-paper ring-ink" : holds ? "bg-card text-ink ring-2 ring-ink" : "bg-card text-ink ring-line hover:ring-ink/40"
              }`}
            >
              {group.label}
              {holds && open !== index && <span className="font-normal text-soft">· {chosen}</span>}
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`transition-transform ${open === index ? "rotate-180" : ""}`}>
                <path d="M6 9l6 6 6-6" />
              </svg>
            </button>
          );
        })}
      </div>
      {open !== null && (
        <div className="mt-3 flex flex-wrap gap-1.5 rounded-[18px] bg-raised/70 p-3">
          {c.groups[open].options.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={chosen === option}
              onClick={() => {
                onChange(option);
                setOwn(false);
              }}
              className={`rounded-full px-3 py-1.5 text-sm transition-colors ${chosen === option ? "bg-ink text-paper" : "bg-card text-ink ring-1 ring-line hover:ring-ink/40"}`}
            >
              {option}
            </button>
          ))}
        </div>
      )}
      {own ? (
        <input
          id={id}
          dir="auto"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          aria-label={label}
          maxLength={120}
          autoFocus={focus}
          className="field mt-3"
        />
      ) : (
        <button
          id={id}
          type="button"
          onClick={() => {
            setOwn(true);
            setFocus(true);
          }}
          className="mt-3 text-sm text-soft underline decoration-line underline-offset-4 hover:text-ink"
        >
          {c.writeOwn}
        </button>
      )}
    </div>
  );
}
