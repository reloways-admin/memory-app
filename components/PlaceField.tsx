"use client";

import { useState } from "react";
import type { Lang } from "@/lib/dates";
import { spotLabel, type Spot } from "@/lib/geo-shape";
import { MESSAGES } from "@/lib/i18n/messages";
import { SpotPicker } from "./SpotPicker";

/** Where a memory is: an album place (by id, or a new one by name) and, when known, its exact spot. */
export type PlaceValue = { placeId: string | null; placeName: string | null; spot: Spot | null };

export const NO_PLACE: PlaceValue = { placeId: null, placeName: null, spot: null };

/**
 * The one "where" box, the same wherever something is added or changed: what is chosen (the place,
 * and its exact spot with a link to Google Maps), and the place search (components/SpotPicker.tsx)
 * to change it: the album's places first, then real places and addresses. A real place brings its
 * spot, and its town becomes the album place (found by name on the server, or made).
 */
export function PlaceField({
  lang,
  places,
  value,
  onChange,
}: {
  lang: Lang;
  /** The album's places, in the reader's language. */
  places: { id: string; name: string }[];
  value: PlaceValue;
  onChange: (value: PlaceValue) => void;
}) {
  const t = MESSAGES[lang];
  const [editing, setEditing] = useState(false);
  const chosenName = value.placeId ? (places.find((place) => place.id === value.placeId)?.name ?? null) : value.placeName;
  const has = !!(chosenName || value.spot);

  if (has && !editing) {
    return (
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2 rounded-xl bg-raised/60 px-3 py-2.5">
        <div className="min-w-0 flex-1">
          {chosenName && (
            <p className="flex items-center gap-1.5 text-sm font-medium">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
                <circle cx="12" cy="10" r="2.3" />
              </svg>
              <bdi>{chosenName}</bdi>
            </p>
          )}
          {value.spot && (
            <a href={value.spot.url} target="_blank" rel="noopener noreferrer" title={t.spot.open} className="mt-0.5 block text-xs text-soft underline decoration-line underline-offset-2 hover:text-ink">
              <bdi>{spotLabel(value.spot)}</bdi> ↗
            </a>
          )}
        </div>
        <div className="flex items-center gap-3 text-sm">
          <button type="button" onClick={() => setEditing(true)} className="text-soft hover:text-ink">
            {t.common.edit}
          </button>
          <button type="button" onClick={() => onChange(NO_PLACE)} className="text-soft hover:text-ink">
            {t.import.noPlace}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <SpotPicker
        lang={lang}
        known={places.map((place) => place.name)}
        initial={editing ? (chosenName ?? "") : ""}
        autoFocus={editing}
        onPick={(choice) => {
          setEditing(false);
          const known = choice.name ? places.find((place) => place.name === choice.name) : undefined;
          if (known) return onChange({ placeId: known.id, placeName: null, spot: value.spot });
          if (choice.spot) {
            const town = (choice.spot.city ?? choice.spot.name ?? "").toLowerCase();
            const same = places.find((place) => place.name.toLowerCase() === town);
            return onChange({ placeId: same?.id ?? null, placeName: same ? null : (choice.spot.city ?? choice.spot.name), spot: choice.spot });
          }
          onChange({ placeId: null, placeName: choice.name, spot: null });
        }}
        onCancel={() => setEditing(false)}
      />
      {editing && (
        <button type="button" onClick={() => setEditing(false)} className="text-xs text-soft hover:text-ink">
          {t.import.cancel}
        </button>
      )}
    </div>
  );
}
