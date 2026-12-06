"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { mergePerson } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import type { Option } from "./PeoplePicker";

/**
 * Making a duplicate card one with this one (admins, the person's page; lib/people-merge.ts): the
 * cards that may be the same person first, any other by name; one confirmation, and the other card's
 * memories, faces and account come here.
 */
export function MergePerson({ lang, personId, name, others, likely }: { lang: Lang; personId: string; name: string; others: Option[]; likely: string[] }) {
  const p = MESSAGES[lang].people;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<Option | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const suggested = others.filter((person) => likely.includes(person.id));
  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? others.filter((person) => person.name.toLowerCase().includes(q)).slice(0, 12) : [];
  }, [others, query]);

  const chip = (person: Option) => (
    <button
      key={person.id}
      type="button"
      onClick={() => setChosen(person)}
      className={`rounded-full px-3 py-1.5 text-sm ring-1 ${chosen?.id === person.id ? "bg-glow-soft ring-glow" : "bg-card ring-line hover:ring-ink/30"}`}
    >
      {person.name}
    </button>
  );

  return (
    <div className="mt-4">
      {note && (
        <p role="status" className="mb-3 rounded-[14px] bg-glow-soft px-4 py-3 text-sm font-medium">
          {note}
        </p>
      )}
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/30">
          {p.mergeButton}
        </button>
      ) : (
        <div className="max-w-xl rounded-[20px] bg-card p-5 ring-1 ring-line">
          <p className="text-sm">{p.mergeHelp(name)}</p>
          {suggested.length > 0 && (
            <>
              <p className="mt-4 text-sm font-medium">{p.mergeLikely}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">{suggested.map(chip)}</div>
            </>
          )}
          <input dir="auto" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={p.mergeSearch} className="field mt-4 w-full" />
          {found.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{found.map(chip)}</div>}
          {chosen && <p className="mt-4 font-medium">{p.mergeConfirm(chosen.name, name)}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!chosen || pending}
              onClick={() =>
                start(async () => {
                  if (!chosen) return;
                  const result = await mergePerson(personId, chosen.id);
                  if (result.ok) {
                    setNote(p.mergeDone(chosen.name));
                    setOpen(false);
                    setChosen(null);
                    setQuery("");
                    router.refresh();
                  } else {
                    setNote(result.reason === "two-members" ? p.mergeTwoMembers : p.mergeFailed);
                  }
                })
              }
              className="btn-primary rounded-full px-5 py-2.5 text-sm font-medium disabled:opacity-50"
            >
              {p.mergeDo}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setChosen(null);
              }}
              className="rounded-full bg-card px-5 py-2.5 text-sm font-medium ring-1 ring-line hover:ring-ink/30"
            >
              {p.mergeCancel}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
