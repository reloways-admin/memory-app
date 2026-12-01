"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { fillMemory } from "@/app/actions";
import { DateField, type DateState } from "@/components/DateField";
import { NO_PLACE, PlaceField, type PlaceValue } from "@/components/PlaceField";
import { decadesFrom, type Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/**
 * "Do you know more?": anyone in the family adds what a memory is missing, a date (a decade with
 * one tap, kept as "around" its middle year, or as exact as known) and a place (app/actions.ts
 * fillMemory). On a memory's page for whoever can't edit it, and one memory after another in
 * "help date them" (components/HelpDating.tsx).
 */
export function KnowMore({
  lang,
  memoryId,
  needDate,
  needPlace,
  places,
  born,
  onDone,
  onSkip,
  framed = true,
}: {
  lang: Lang;
  memoryId: string;
  needDate: boolean;
  needPlace: boolean;
  places: { id: string; name: string }[];
  born?: string | null;
  onDone?: () => void;
  onSkip?: () => void;
  framed?: boolean;
}) {
  const t = MESSAGES[lang];
  const m = t.know;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [date, setDate] = useState<DateState>({ precision: "year", value: "", approx: true });
  const [place, setPlace] = useState<PlaceValue>(NO_PLACE);
  const [saved, setSaved] = useState(false);
  const hasDate = date.precision !== "none" && /^\d{4}/.test(date.value);
  const hasPlace = !!(place.placeId || place.placeName || place.spot);
  const labels = { exact: t.edit.exact, month: t.edit.month, year: t.edit.year, around: t.edit.around, noDate: t.edit.noDate };

  const save = () =>
    start(async () => {
      const result = await fillMemory({
        id: memoryId,
        ...(needDate && hasDate ? { date: date.value, approx: date.precision === "year" && date.approx } : {}),
        ...(needPlace && hasPlace ? { placeId: place.placeId, placeName: place.placeName, spot: place.spot } : {}),
      });
      if (!result.ok) return;
      if (onDone) onDone();
      else setSaved(true);
      router.refresh();
    });

  if (saved) return <p className="rounded-[18px] bg-glow-soft/50 px-4 py-3 text-sm font-medium">{m.saved}</p>;

  return (
    <section className={framed ? "rounded-[20px] bg-glow-soft/40 p-4 ring-1 ring-glow/30 md:p-5" : ""}>
      {framed && (
        <>
          <h2 className="font-semibold">{m.title}</h2>
          <p className="mt-1 text-sm text-soft">{m.help}</p>
        </>
      )}
      {needDate && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-medium">{m.when}</p>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {decadesFrom(born).map((decade) => {
              const on = date.precision === "year" && date.approx && date.value === String(decade + 5);
              return (
                <button
                  key={decade}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setDate({ precision: "year", value: String(decade + 5), approx: true })}
                  className={`rounded-full px-3 py-1 text-sm ring-1 ${on ? "bg-ink text-paper ring-ink" : "bg-card text-soft ring-line hover:text-ink"}`}
                >
                  {m.decade(decade)}
                </button>
              );
            })}
          </div>
          <DateField state={date} onChange={setDate} labels={labels} compact />
        </div>
      )}
      {needPlace && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-medium">{m.where}</p>
          <PlaceField lang={lang} places={places} value={place} onChange={setPlace} />
        </div>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="button" disabled={pending || !((needDate && hasDate) || (needPlace && hasPlace))} onClick={save} className="btn-primary rounded-full px-6 py-2.5 font-medium disabled:opacity-40">
          {m.save}
        </button>
        {onSkip && (
          <button type="button" disabled={pending} onClick={onSkip} className="rounded-full px-5 py-2.5 text-soft ring-1 ring-line hover:text-ink">
            {m.skip}
          </button>
        )}
      </div>
    </section>
  );
}
