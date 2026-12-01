"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createPerson, createPlace } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { PlusIcon } from "./Icons";
import { RelationPicker } from "./RelationPicker";

/**
 * Adding a person, at the top of the People page: a button that opens a card with the name and,
 * as everywhere else, the role picker (groups and a tap, or one's own words). Its role places them
 * in the tree (lib/roles.ts). The new person's page opens after.
 */
export function AddPersonForm({ lang, who }: { lang: Lang; who: string }) {
  const t = MESSAGES[lang];
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [relation, setRelation] = useState("");
  const [existing, setExisting] = useState<{ id: string; name: string } | null>(null);
  const [pending, start] = useTransition();
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn-primary mt-5 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-[15px] font-medium"
      >
        <PlusIcon size={18} strokeWidth={2.2} />
        {t.people.add}
      </button>
    );
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        start(async () => {
          const person = await createPerson(name, relation);
          // Someone with this name is here already: say so rather than drop the chosen role.
          if (person?.existed) setExisting(person);
          else if (person) router.push(`/people/${person.id}`);
        });
      }}
      className="mt-5 space-y-5 rounded-[24px] bg-card p-5 ring-1 ring-line md:p-6"
    >
      <h2 className="text-lg font-semibold tracking-tight">{t.people.add}</h2>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">{t.people.name}</span>
        <input
          dir="auto"
          value={name}
          onChange={(event) => (setName(event.target.value), setExisting(null))}
          maxLength={80}
          className="field"
          autoFocus
        />
      </label>
      {existing && (
        <p className="rounded-[14px] bg-glow-soft px-4 py-3 text-sm">
          {t.people.exists(existing.name)}{" "}
          <Link href={`/people/${existing.id}`} className="font-medium underline underline-offset-2">
            {t.people.openCard}
          </Link>
        </p>
      )}
      <div>
        <p className="mb-3 text-sm font-medium">{t.family.relationLabel(who)}</p>
        <RelationPicker lang={lang} value={relation} onChange={setRelation} label={t.family.relationLabel(who)} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending || !name.trim()} className="btn-primary rounded-full px-6 py-2.5 font-medium disabled:opacity-50">
          {pending ? t.common.saving : t.people.add}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setName("");
            setRelation("");
          }}
          className="rounded-full px-4 py-2 text-sm font-medium text-soft hover:text-ink"
        >
          {t.common.cancel}
        </button>
      </div>
    </form>
  );
}

export function AddPlaceForm({ lang }: { lang: Lang }) {
  const t = MESSAGES[lang];
  const router = useRouter();
  const [name, setName] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        start(async () => {
          const place = await createPlace(name);
          if (place) router.push(`/places/${place.id}`);
        });
      }}
      className="flex gap-2"
    >
      <input value={name} onChange={(event) => setName(event.target.value)} placeholder={t.places.name} maxLength={120} className="field" />
      <button type="submit" disabled={pending || !name.trim()} className="btn-primary shrink-0 rounded-full px-5 text-sm font-medium disabled:opacity-50">
        {t.places.add}
      </button>
    </form>
  );
}
