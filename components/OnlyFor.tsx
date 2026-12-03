"use client";

import { useState, useTransition } from "react";
import { setOnlyFor, setWhere } from "@/app/calm-actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

type Now = "all" | "waiting" | "personal" | "only";

/**
 * On a memory's page, for whoever may change it: who sees it (lib/calm.ts). While the place has
 * the selection on: for everyone (the selection; someone else's photo waits for an admin),
 * personal (the personal area only), or, for something very special, only the people chosen here
 * (and the admins). With the selection off: everyone, or only for a few.
 */
export function WhoSees({
  memoryId,
  lang,
  people,
  now,
  selection,
  admin,
  writing,
}: {
  memoryId: string;
  lang: Lang;
  people: { id: string; name: string }[];
  now: Now;
  /** The place has the selection on. */
  selection: boolean;
  admin: boolean;
  /** Words (a story): for everyone straight away. */
  writing: boolean;
}) {
  const t = MESSAGES[lang];
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set());
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);

  const run = (job: () => Promise<{ ok: boolean }>) =>
    start(async () => {
      setFailed(false);
      setOpen(false);
      if (!(await job()).ok) setFailed(true);
    });

  // For everyone: in the selection (or, for whoever shared it, waiting for an admin to take it);
  // with the selection off, anything not kept for a few. An admin sees a waiting one as not yet in.
  const forAll = selection ? now === "all" || (now === "waiting" && !admin) : now !== "only";
  const pill = (active: boolean, label: string, onClick: () => void, extra?: Record<string, unknown>) => (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      disabled={pending}
      onClick={onClick}
      {...extra}
      className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-60 ${active ? "bg-ink text-paper" : "text-soft hover:text-ink"}`}
    >
      {label}
    </button>
  );
  const help =
    now === "only"
      ? null
      : now === "waiting"
        ? `${t.calm.waitingTag}: ${t.calm.shareAllWait}`
        : !selection
          ? null
          : now === "personal"
            ? t.calm.sharePersonalHelp
            : writing || admin
              ? t.calm.shareAllHelp
              : t.calm.shareAllWait;

  return (
    <div className="mt-4 text-sm">
      <div className="flex flex-wrap items-center gap-2 text-soft">
        <span>{t.calm.whoSees}:</span>
        <div role="radiogroup" aria-label={t.calm.whoSees} className="inline-flex flex-wrap rounded-full bg-raised p-1 ring-1 ring-line">
          {pill(forAll, selection ? t.calm.shareAll : t.calm.everyone, () =>
            selection ? run(() => setWhere(memoryId, "all")) : run(() => setOnlyFor(memoryId, [])),
          )}
          {selection && pill(now === "personal", t.calm.sharePersonal, () => run(() => setWhere(memoryId, "personal")))}
          {people.length > 0 && pill(now === "only", t.calm.onlyForPick, () => setOpen((value) => !value), { "aria-expanded": open })}
        </div>
      </div>
      {help && <p className="mt-2 text-xs text-soft">{help}</p>}
      {open && (
        <div className="mt-3 rounded-[18px] bg-card p-4 ring-1 ring-line">
          <p className="text-xs text-soft">{t.calm.onlyForHelp}</p>
          <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
            {people.map((person) => (
              <li key={person.id}>
                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-raised">
                  <input
                    type="checkbox"
                    checked={chosen.has(person.id)}
                    onChange={(event) =>
                      setChosen((before) => {
                        const next = new Set(before);
                        if (event.target.checked) next.add(person.id);
                        else next.delete(person.id);
                        return next;
                      })
                    }
                    className="h-4 w-4 accent-[var(--ink)]"
                  />
                  <bdi>{person.name}</bdi>
                </label>
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled={pending || chosen.size === 0}
            onClick={() => run(() => setOnlyFor(memoryId, [...chosen]))}
            className="btn-primary mt-3 rounded-full px-4 py-2 text-xs font-medium disabled:opacity-40"
          >
            {t.calm.onlyForSave}
          </button>
        </div>
      )}
      {failed && <p className="mt-2 text-xs text-red-600">{t.common.error}</p>}
    </div>
  );
}

/** Above a memory kept for a few: for whom; whoever may change it can show it to everyone again. */
export function OnlyForNote({ memoryId, note, canEdit, labels }: { memoryId: string; note: string; canEdit: boolean; labels: { showEveryone: string; error: string } }) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-[18px] bg-glow-soft px-4 py-3 ring-1 ring-glow/30">
      <p className="min-w-0 flex-1 basis-60 text-sm font-medium">{note}</p>
      {canEdit && (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setFailed(false);
              if (!(await setOnlyFor(memoryId, [])).ok) setFailed(true);
            })
          }
          className="shrink-0 rounded-full bg-ink px-4 py-2 text-sm font-medium text-paper disabled:opacity-60"
        >
          {labels.showEveryone}
        </button>
      )}
      {failed && <p className="w-full text-xs text-red-600">{labels.error}</p>}
    </div>
  );
}
