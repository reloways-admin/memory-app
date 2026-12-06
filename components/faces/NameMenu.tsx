"use client";

import { useId, useState, useTransition } from "react";
import { createPerson } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

export type NameOption = { id: string; name: string; note?: string };

/**
 * Who a face is, as one quiet menu (the faces sheet on "Don't match", and a photo's faces page): a
 * tap on the name opens the list, the photo's own names first, then everyone; a word narrows it, and
 * a name nobody has yet can be added (a new card, app/actions.ts: createPerson). Choosing saves at
 * once and closes the list.
 */
export function NameMenu({
  lang,
  value,
  first,
  all,
  onChoose,
  onCreated,
  disabled,
}: {
  lang: Lang;
  /** Who the face is now, if anyone. */
  value: string | null;
  /** The photo's own names, shown first. */
  first: NameOption[];
  all: NameOption[];
  onChoose: (personId: string) => void;
  /** Lets a new name be added; without it the list only chooses. */
  onCreated?: (person: { id: string; name: string }) => void;
  disabled?: boolean;
}) {
  const f = MESSAGES[lang].faces;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pending, start] = useTransition();
  const listId = useId();
  const now = [...first, ...all].find((one) => one.id === value);
  const words = query.trim().toLocaleLowerCase(lang);
  const fits = (one: NameOption) => !words || one.name.toLocaleLowerCase(lang).includes(words);
  const firstIds = new Set(first.map((one) => one.id));
  const top = first.filter(fits);
  const rest = all.filter((one) => !firstIds.has(one.id) && fits(one));
  const exact = [...first, ...all].some((one) => one.name.toLocaleLowerCase(lang) === words);

  const choose = (id: string) => {
    setOpen(false);
    setQuery("");
    if (id !== value) onChoose(id);
  };
  const add = () =>
    start(async () => {
      const person = await createPerson(query.trim());
      if (!person) return;
      onCreated?.(person);
      choose(person.id);
    });

  const row = (one: NameOption) => (
    <li key={one.id} role="option" aria-selected={one.id === value}>
      <button
        type="button"
        onClick={() => choose(one.id)}
        className={`flex w-full items-center gap-2 rounded-[10px] px-3 py-2.5 text-start text-[15px] hover:bg-raised focus-visible:bg-raised ${one.id === value ? "font-semibold" : ""}`}
      >
        <span className="min-w-0 flex-1 truncate">
          {one.name}
          {one.note && <span className="ms-1.5 text-xs font-normal text-soft">· {one.note}</span>}
        </span>
        {one.id === value && <span aria-hidden="true">✓</span>}
      </button>
    </li>
  );

  return (
    <div className="mt-3">
      <button
        type="button"
        disabled={disabled || pending}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between gap-3 rounded-[14px] bg-card px-4 py-3 text-start ring-1 ring-line hover:ring-ink/30 disabled:opacity-50"
      >
        <span className={`truncate ${now ? "font-medium" : "text-soft"}`}>{now ? now.name : f.menuPick}</span>
        <span aria-hidden="true" className={`text-soft transition ${open ? "rotate-180" : ""}`}>
          ▾
        </span>
      </button>
      {open && (
        <div id={listId} className="mt-2 rounded-[14px] bg-card p-2 ring-1 ring-line">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && words) {
                event.preventDefault();
                const only = [...top, ...rest];
                if (only.length === 1) choose(only[0].id);
                else if (!exact && onCreated && !only.length) add();
              }
            }}
            placeholder={onCreated ? f.menuSearchAdd : f.menuSearch}
            aria-label={onCreated ? f.menuSearchAdd : f.menuSearch}
            className="w-full rounded-[10px] bg-raised px-3 py-2 text-[15px] outline-none focus:ring-2 focus:ring-glow"
          />
          <ul role="listbox" aria-label={f.menuPick} className="mt-2 max-h-64 overflow-y-auto">
            {top.length > 0 && <li role="presentation" className="px-3 pb-1 pt-1 text-xs font-medium text-soft">{f.menuOnPhoto}</li>}
            {top.map(row)}
            {rest.length > 0 && <li role="presentation" className={`px-3 pb-1 text-xs font-medium text-soft ${top.length ? "mt-2 border-t border-line pt-3" : "pt-1"}`}>{f.menuEveryone}</li>}
            {rest.map(row)}
            {words && !exact && onCreated && (
              <li role="presentation">
                <button type="button" disabled={pending} onClick={add} className="mt-1 flex w-full items-center gap-2 rounded-[10px] px-3 py-2.5 text-start text-[15px] text-glow-ink hover:bg-raised disabled:opacity-50">
                  <span aria-hidden="true">+</span>
                  {f.menuAdd(query.trim())}
                </button>
              </li>
            )}
            {!top.length && !rest.length && !(words && onCreated) && <li role="presentation" className="px-3 py-2.5 text-sm text-soft">{f.menuNone}</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
