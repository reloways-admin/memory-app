"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { faceGroup, nameGroup, type GroupItem } from "@/app/face-actions";
import type { Lang } from "@/lib/dates";
import { faceCrop } from "@/lib/faces";
import { MESSAGES } from "@/lib/i18n/messages";
import { PeoplePicker, type Option } from "../PeoplePicker";

/**
 * "Who is this?", one group of look-alike faces at a time (app/faces, lib/face-sweep.ts): the faces
 * are shown, a tap takes out one that isn't the same person, and one answer names the whole group.
 */
export function FaceGroups({ lang, people: first, groups: firstGroups }: { lang: Lang; people: Option[]; groups: { groupId: string; photos: number }[] }) {
  const f = MESSAGES[lang].faces;
  const router = useRouter();
  const [groups, setGroups] = useState(firstGroups);
  const [people, setPeople] = useState(first);
  const [at, setAt] = useState(0);
  // The faces of the group shown, once they came (with the group they are of), and what was said about them.
  const [loaded, setLoaded] = useState<{ groupId: string; items: GroupItem[]; off: string[]; person: string | null } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const group = groups[Math.min(at, groups.length - 1)];
  const current = loaded && group && loaded.groupId === group.groupId ? loaded : null;
  const items = current?.items ?? null;
  const off = current?.off ?? [];
  const person = current?.person ?? null;
  const change = (next: Partial<{ off: string[]; person: string | null }>) => setLoaded((had) => (had ? { ...had, ...next } : had));

  useEffect(() => {
    if (!group) return;
    let live = true;
    void faceGroup(group.groupId).then((result) => {
      if (live) setLoaded({ groupId: group.groupId, items: result.ok ? result.items : [], off: [], person: null });
    });
    return () => {
      live = false;
    };
  }, [group]);

  const name = people.find((one) => one.id === person)?.name ?? "";
  return (
    <section className="mt-6">
      <h2 className="text-xl font-semibold">{f.groupsTitle}</h2>
      {note && (
        <p role="status" className="mt-3 rounded-[14px] bg-glow-soft px-4 py-3 text-sm font-medium">
          {note}
        </p>
      )}
      {!group ? (
        <p className="mt-3 text-soft">{f.groupsNone}</p>
      ) : (
        <div className="mt-3 rounded-[20px] bg-card p-5 ring-1 ring-line">
          <p className="text-sm text-soft">
            {f.groupOf(Math.min(at, groups.length - 1) + 1, groups.length)} · {f.groupPhotos(group.photos)}
          </p>
          <p className="mt-1 max-w-prose text-sm text-soft">{f.groupHelp}</p>
          {items === null ? (
            <p className="mt-4 text-soft">{f.getReady}</p>
          ) : (
            <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
              {items.map((item) => {
                const crop = faceCrop(item.box, item.width, item.height);
                const out = off.includes(item.faceId);
                return (
                  <button
                    key={item.faceId}
                    type="button"
                    aria-pressed={!out}
                    onClick={() => change({ off: out ? off.filter((id) => id !== item.faceId) : [...off, item.faceId] })}
                    className={`relative aspect-square overflow-hidden rounded-[12px] bg-print bg-no-repeat transition ${out ? "opacity-35 ring-1 ring-line" : "ring-2 ring-glow"}`}
                    style={{ backgroundImage: `url(${item.src})`, backgroundSize: `${crop.size}% auto`, backgroundPosition: `${crop.x}% ${crop.y}%` }}
                  >
                    {out && <span className="absolute inset-0 grid place-items-center text-3xl font-light text-ink">×</span>}
                  </button>
                );
              })}
            </div>
          )}
          <p className="mt-5 mb-1.5 text-sm font-medium">{f.whoIsIt}</p>
          <PeoplePicker
            all={people}
            selected={person ? [person] : []}
            onChange={(ids) => change({ person: ids.filter((id) => id !== person).at(-1) ?? null })}
            onCreated={(created) => setPeople((list) => [...list, created])}
            labels={{ newPerson: MESSAGES[lang].edit.newPerson, add: MESSAGES[lang].edit.addPerson }}
          />
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending || !person || !items?.length}
              onClick={() =>
                start(async () => {
                  const seen = (items ?? []).map((item) => item.faceId).filter((id) => !off.includes(id));
                  if (!person) return;
                  const result = await nameGroup(group.groupId, person, seen, off);
                  if (result.ok) {
                    setNote(f.groupNamed(name, result.named));
                    setGroups((list) => list.filter((one) => one.groupId !== group.groupId));
                    router.refresh();
                  }
                })
              }
              className="btn-primary rounded-full px-5 py-2.5 text-sm font-medium disabled:opacity-50"
            >
              {person ? f.groupName(name, group.photos) : f.whoIsIt}
            </button>
            {groups.length > 1 && (
              <button type="button" disabled={pending} onClick={() => setAt((at + 1) % groups.length)} className="rounded-full bg-card px-5 py-2.5 text-sm font-medium ring-1 ring-line hover:ring-ink/30">
                {f.groupSkip}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
