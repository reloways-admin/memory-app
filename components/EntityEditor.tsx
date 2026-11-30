"use client";

import { useState, useTransition } from "react";
import { deletePerson, deletePlace, updatePerson, updatePlace } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

type Value = { id: string; name: string; relation?: string | null; about: string | null };

/** Editing a person or a place, folded away until needed. */
export function EntityEditor({
  kind,
  lang,
  canDelete,
  value,
}: {
  kind: "person" | "place";
  lang: Lang;
  canDelete: boolean;
  value: Value;
}) {
  const t = MESSAGES[lang];
  const [name, setName] = useState(value.name);
  const [relation, setRelation] = useState(value.relation ?? "");
  const [about, setAbout] = useState(value.about ?? "");
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  return (
    <details className="rounded-2xl border border-line bg-card/60 px-5 py-4">
      <summary className="cursor-pointer text-sm text-soft">{t.common.edit}</summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setSaved(false);
          start(async () => {
            const result =
              kind === "person"
                ? await updatePerson({ id: value.id, name, relation, about })
                : await updatePlace({ id: value.id, name, about });
            setSaved(result.ok);
          });
        }}
        className="mt-4 space-y-3"
      >
        <input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} className="field" aria-label={t.people.name} />
        {kind === "person" && (
          <input
            value={relation}
            onChange={(event) => setRelation(event.target.value)}
            placeholder={t.people.relationHelp}
            maxLength={120}
            className="field"
            aria-label={t.people.relation}
          />
        )}
        <textarea dir="auto"
          value={about}
          onChange={(event) => setAbout(event.target.value)}
          placeholder={kind === "person" ? t.people.about : t.places.about}
          rows={4}
          maxLength={4000}
          className="field words"
        />
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={pending || !name.trim()} className="btn-primary rounded-full px-5 py-2 text-sm font-medium disabled:opacity-50">
            {pending ? t.common.saving : t.common.save}
          </button>
          {saved && <span className="text-sm text-soft">{t.common.saved}</span>}
          {canDelete && (
            <button
              type="button"
              onClick={() => {
                if (kind === "person" ? window.confirm(t.people.confirmDelete) : window.confirm(t.common.delete + "?")) {
                  start(() => (kind === "person" ? deletePerson(value.id) : deletePlace(value.id)));
                }
              }}
              className="ms-auto text-xs text-faint hover:text-red-600"
            >
              {kind === "person" ? t.people.deletePerson : t.common.delete}
            </button>
          )}
        </div>
      </form>
    </details>
  );
}
