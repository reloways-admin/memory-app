"use client";

import { useState, useTransition } from "react";
import { deletePerson, deletePlace, updatePerson, updatePlace } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { LANGS, MESSAGES } from "@/lib/i18n/messages";
import { roleIn } from "@/lib/roles";
import { EditIcon } from "./Icons";
import { RelationPicker } from "./RelationPicker";

type Value = { id: string; name: string; names?: Partial<Record<Lang, string>>; relation?: string | null; about: string | null };

/**
 * Editing a person or a place: a button in the row under the title, which opens the form in a card
 * on its own line below that row (the row is a wrapping flex row; the card takes its full width).
 */
export function EntityEditor({
  kind,
  lang,
  canDelete,
  canEditRole = true,
  value,
}: {
  kind: "person" | "place";
  lang: Lang;
  canDelete: boolean;
  /** Who a person is: only they (from their own account) or an admin may change it. */
  canEditRole?: boolean;
  value: Value;
}) {
  const t = MESSAGES[lang];
  const [name, setName] = useState(value.name);
  // Sent only when changed here, so a renamed person or place gets fresh names from the AI.
  const [names, setNames] = useState<Partial<Record<Lang, string>>>(value.names ?? {});
  const [namesEdited, setNamesEdited] = useState(false);
  const [relation, setRelation] = useState(value.relation ?? "");
  const [about, setAbout] = useState(value.about ?? "");
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium ring-1 transition-colors ${
          open ? "bg-ink text-paper ring-ink" : "bg-card text-ink ring-line hover:ring-ink/40"
        }`}
      >
        <EditIcon size={14} />
        {t.common.edit}
      </button>
      {open && (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setFailed(false);
          start(async () => {
            const result =
              kind === "person"
                ? await updatePerson({ id: value.id, name, relation, about, names: namesEdited ? names : undefined })
                : await updatePlace({ id: value.id, name, about, names: namesEdited ? names : undefined });
            // Saved: the page above shows the new words, so the card closes.
            if (result.ok) setOpen(false);
            else setFailed(true);
          });
        }}
        className="order-last mt-2 max-w-xl basis-full space-y-3 rounded-[22px] bg-card p-5 ring-1 ring-line"
      >
        <input dir="auto" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} className="field" aria-label={t.people.name} />
        <fieldset className="rounded-xl bg-raised/60 p-3">
          <legend className="sr-only">{t.common.namesTitle}</legend>
          <p className="text-xs font-medium text-soft" aria-hidden="true">
            {t.common.namesTitle}
          </p>
          <p className="mt-0.5 text-xs text-faint">{t.common.namesHelp}</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {LANGS.map((code) => (
              <label key={code} className="block text-xs text-faint">
                {MESSAGES[code].langName}
                <input
                  dir={code === "he" ? "rtl" : "ltr"}
                  lang={code}
                  value={names[code] ?? ""}
                  onChange={(event) => {
                    setNames({ ...names, [code]: event.target.value });
                    setNamesEdited(true);
                  }}
                  maxLength={120}
                  className="field mt-1 py-2 text-sm"
                />
              </label>
            ))}
          </div>
        </fieldset>
        {kind === "person" &&
          (canEditRole ? (
            // The same choices as at the first visit and when inviting: groups of roles, or one's own words.
            <div className="rounded-[18px] bg-raised/60 p-4">
              <p className="mb-3 text-sm font-medium">{t.people.relation}</p>
              <RelationPicker lang={lang} value={relation} onChange={setRelation} label={t.people.relation} />
            </div>
          ) : (
            // Only they or an admin say who they are: shown, not editable.
            <div className="rounded-[18px] bg-raised/60 p-4">
              <p className="text-sm font-medium">{t.people.relation}</p>
              <p dir="auto" className="mt-1 text-[15px]">
                {roleIn(relation, lang) ?? (relation || "—")}
              </p>
              <p className="mt-2 text-xs text-soft">{t.people.roleLocked}</p>
            </div>
          ))}
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">{kind === "person" ? t.people.about : t.places.about}</span>
          <textarea
            dir="auto"
            value={about}
            onChange={(event) => setAbout(event.target.value)}
            placeholder={kind === "person" ? t.people.about : t.places.about}
            rows={4}
            maxLength={4000}
            className="field words"
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={pending || !name.trim()} className="btn-primary rounded-full px-5 py-2 text-sm font-medium disabled:opacity-50">
            {pending ? t.common.saving : t.common.save}
          </button>
          <button type="button" onClick={() => setOpen(false)} className="text-sm text-soft hover:text-ink">
            {t.common.cancel}
          </button>
          {failed && <span className="text-sm text-red-600">{t.common.error}</span>}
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
      )}
    </>
  );
}
