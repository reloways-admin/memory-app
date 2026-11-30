"use client";

import { useMemo, useState, useTransition } from "react";
import { createPerson, createPlace } from "@/app/actions";

export type Option = { id: string; name: string };

/** Who is in it: tap people already known, or write a new name. */
export function PeoplePicker({
  all,
  selected,
  onChange,
  onCreated,
  labels,
}: {
  all: Option[];
  selected: string[];
  onChange: (ids: string[]) => void;
  onCreated: (person: Option) => void;
  labels: { newPerson: string; add: string };
}) {
  const [query, setQuery] = useState("");
  const [pending, start] = useTransition();
  const chosen = new Set(selected);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((person) => chosen.has(person.id) || !q || person.name.toLowerCase().includes(q)).slice(0, 40);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, query, selected]);
  const exact = all.find((person) => person.name.toLowerCase() === query.trim().toLowerCase());

  function toggle(id: string) {
    onChange(chosen.has(id) ? selected.filter((value) => value !== id) : [...selected, id]);
  }

  function add() {
    const name = query.trim();
    if (!name) return;
    if (exact) {
      if (!chosen.has(exact.id)) onChange([...selected, exact.id]);
      setQuery("");
      return;
    }
    start(async () => {
      const person = await createPerson(name);
      if (person) {
        onCreated(person);
        onChange([...selected, person.id]);
        setQuery("");
      }
    });
  }

  return (
    <div className="space-y-2">
      {shown.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {shown.map((person) => (
            <button
              key={person.id}
              type="button"
              aria-pressed={chosen.has(person.id)}
              onClick={() => toggle(person.id)}
              className={`rounded-full border px-3 py-1 text-sm ${
                chosen.has(person.id) ? "border-ink bg-ink text-paper" : "border-line text-soft hover:text-ink"
              }`}
            >
              {person.name}
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add();
            }
          }}
          placeholder={labels.newPerson}
          maxLength={80}
          className="field"
        />
        <button
          type="button"
          onClick={add}
          disabled={pending || !query.trim()}
          className="shrink-0 rounded-full border border-line px-4 text-sm disabled:opacity-40"
        >
          {labels.add}
        </button>
      </div>
    </div>
  );
}

/** Where: one known place, or a new one. */
export function PlacePicker({
  all,
  value,
  onChange,
  onCreated,
  labels,
}: {
  all: Option[];
  value: string | null;
  onChange: (id: string | null) => void;
  onCreated: (place: Option) => void;
  labels: { noPlace: string; newPlace: string; add: string };
}) {
  const [name, setName] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      {all.length > 0 && (
        <select value={value ?? ""} onChange={(event) => onChange(event.target.value || null)} className="field">
          <option value="">{labels.noPlace}</option>
          {all.map((place) => (
            <option key={place.id} value={place.id}>
              {place.name}
            </option>
          ))}
        </select>
      )}
      <div className="flex gap-2">
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              (event.currentTarget.nextElementSibling as HTMLButtonElement | null)?.click();
            }
          }}
          placeholder={labels.newPlace}
          maxLength={120}
          className="field"
        />
        <button
          type="button"
          disabled={pending || !name.trim()}
          onClick={() =>
            start(async () => {
              const place = await createPlace(name);
              if (place) {
                onCreated(place);
                onChange(place.id);
                setName("");
              }
            })
          }
          className="shrink-0 rounded-full border border-line px-4 text-sm disabled:opacity-40"
        >
          {labels.add}
        </button>
      </div>
    </div>
  );
}
