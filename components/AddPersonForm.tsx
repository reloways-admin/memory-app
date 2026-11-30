"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createPerson, createPlace } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

export function AddPersonForm({ lang }: { lang: Lang }) {
  const t = MESSAGES[lang];
  const router = useRouter();
  const [name, setName] = useState("");
  const [relation, setRelation] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        start(async () => {
          const person = await createPerson(name, relation);
          if (person) router.push(`/people/${person.id}`);
        });
      }}
      className="space-y-3 rounded-2xl border border-line bg-card/70 p-5"
    >
      <h2 className="font-medium">{t.people.add}</h2>
      <input value={name} onChange={(event) => setName(event.target.value)} placeholder={t.people.name} maxLength={80} className="field" />
      <input
        value={relation}
        onChange={(event) => setRelation(event.target.value)}
        placeholder={t.people.relationHelp}
        maxLength={120}
        className="field"
      />
      <button type="submit" disabled={pending || !name.trim()} className="btn-primary rounded-full px-5 py-2 text-sm font-medium disabled:opacity-50">
        {t.people.add}
      </button>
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
