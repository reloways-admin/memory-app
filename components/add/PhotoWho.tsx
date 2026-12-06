"use client";

import { useState } from "react";
import type { Lang } from "@/lib/dates";
import { faceCrop, type FaceBox } from "@/lib/faces";
import { MESSAGES } from "@/lib/i18n/messages";
import { PeoplePicker, type Option } from "../PeoplePicker";

/**
 * "Who's in it" for one photo being added (components/add/PhotoUploader.tsx): the people in it, each
 * can be taken off (×) and more added, with the ones the site knows by face marked so; and a question
 * for each face the site thinks may be someone (lib/face-look.ts).
 */
export function PhotoWho({
  lang,
  people,
  who,
  byFace,
  questions,
  thumb,
  width,
  height,
  onRemove,
  onAdd,
  onAnswer,
  onCreated,
}: {
  lang: Lang;
  people: Option[];
  who: string[];
  byFace: Set<string>;
  questions: { faceId: string; personId: string; box: FaceBox }[];
  thumb: string;
  width: number;
  height: number;
  onRemove: (personId: string) => void;
  onAdd: (personId: string) => void;
  onAnswer: (faceId: string, yes: boolean) => void;
  onCreated: (person: Option) => void;
}) {
  const t = MESSAGES[lang];
  const [adding, setAdding] = useState(false);
  const name = (id: string) => people.find((person) => person.id === id)?.name ?? "…";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="me-1 text-xs text-soft">{t.memory.peoplePhoto}</span>
        {who.map((id) => (
          <span key={id} className="inline-flex items-center gap-1 rounded-full bg-raised py-1 ps-3 pe-1 text-sm ring-1 ring-line">
            {name(id)}
            {byFace.has(id) && <span className="text-xs text-faint">· {t.add.byFace}</span>}
            <button
              type="button"
              onClick={() => onRemove(id)}
              aria-label={`${t.add.remove}: ${name(id)}`}
              className="grid h-6 w-6 place-items-center rounded-full text-faint hover:bg-card hover:text-ink"
            >
              ×
            </button>
          </span>
        ))}
        <button type="button" onClick={() => setAdding(!adding)} className="rounded-full px-2.5 py-1 text-sm text-soft underline-offset-2 hover:text-ink hover:underline">
          + {t.edit.addPerson}
        </button>
      </div>
      {adding && (
        <PeoplePicker
          all={people}
          selected={who}
          onChange={(next) => {
            for (const id of who) if (!next.includes(id)) onRemove(id);
            for (const id of next) if (!who.includes(id)) onAdd(id);
          }}
          onCreated={onCreated}
          labels={{ newPerson: t.edit.newPerson, add: t.edit.addPerson }}
        />
      )}
      {questions.map((question) => {
        const crop = faceCrop(question.box, width, height);
        return (
          <div key={question.faceId} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-glow-soft p-2">
            <span className="flex min-w-0 flex-1 basis-40 items-center gap-2.5">
              <span
                aria-hidden
                className="h-12 w-12 shrink-0 rounded-lg bg-no-repeat"
                style={{ backgroundImage: `url(${thumb})`, backgroundSize: `${crop.size}%`, backgroundPosition: `${crop.x}% ${crop.y}%` }}
              />
              <span className="min-w-0 text-sm font-medium">{t.faces.askTitle(name(question.personId))}</span>
            </span>
            <span className="flex gap-2">
              <button type="button" onClick={() => onAnswer(question.faceId, true)} className="btn-primary rounded-full px-4 py-1.5 text-sm font-medium">
                {t.faces.yes}
              </button>
              <button type="button" onClick={() => onAnswer(question.faceId, false)} className="rounded-full bg-card px-4 py-1.5 text-sm ring-1 ring-line hover:ring-ink/30">
                {t.faces.no}
              </button>
            </span>
          </div>
        );
      })}
    </div>
  );
}
