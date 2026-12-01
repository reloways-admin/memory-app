"use client";

import { useState } from "react";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/**
 * Who someone is to the person remembered: groups first (family, partner, friends, work and
 * school, around us), one opens into its roles, and a tap fills the words. Anything else is
 * written in one's own words. Used by the member themselves (MyRelation) and when inviting
 * someone (FamilyAdmin).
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
  // The group that holds the current words, if any, starts open.
  const [open, setOpen] = useState<number | null>(() => {
    const index = c.groups.findIndex((group) => group.options.includes(value));
    return index >= 0 ? index : null;
  });

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {c.groups.map((group, index) => (
          <button
            key={group.label}
            type="button"
            aria-expanded={open === index}
            onClick={() => setOpen(open === index ? null : index)}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium ring-1 transition-colors ${
              open === index ? "bg-ink text-paper ring-ink" : "bg-card text-ink ring-line hover:ring-ink/40"
            }`}
          >
            {group.label}
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`transition-transform ${open === index ? "rotate-180" : ""}`}>
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        ))}
      </div>
      {open !== null && (
        <div className="mt-3 flex flex-wrap gap-1.5 rounded-[18px] bg-raised/70 p-3">
          {c.groups[open].options.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={value === option}
              onClick={() => onChange(option)}
              className={`rounded-full px-3 py-1.5 text-sm transition-colors ${value === option ? "bg-ink text-paper" : "bg-card text-ink ring-1 ring-line hover:ring-ink/40"}`}
            >
              {option}
            </button>
          ))}
        </div>
      )}
      <input
        id={id}
        dir="auto"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={label}
        maxLength={120}
        className="field mt-3"
      />
      <p className="mt-1.5 text-xs text-faint">{c.writeOwn}</p>
    </div>
  );
}
