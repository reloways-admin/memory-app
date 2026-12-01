import Link from "next/link";
import type { Messages } from "@/lib/i18n/messages";
import { placeOf, SIDE_GROUPS, TREE_ROWS, type Place } from "@/lib/roles";
import { Avatar } from "@/components/Avatar";

export type TreePerson = { id: string; name: string; relation: string | null; shown: string | null; face: string | null };

/**
 * The People page as a tree around the person remembered: grandparents and parents above,
 * brothers, sisters and partner beside, children and grandchildren below, and friends, work and
 * school, and the people around them at the side. Placed only by a role someone chose
 * (lib/roles.ts), and only what is there is drawn: a place nobody is in has no row, no label and
 * no "not yet", so nothing points at what is missing.
 */
export function PeopleTree({ people, who, photo, t }: { people: TreePerson[]; who: string; photo: string | null; t: Messages }) {
  const at = new Map<Place, TreePerson[]>();
  for (const person of people) {
    const place = placeOf(person.relation);
    at.set(place, [...(at.get(place) ?? []), person]);
  }
  const has = (place: Place) => (at.get(place)?.length ?? 0) > 0;
  const rows = TREE_ROWS.filter((row) => row.generation === 0 || row.places.some(has));
  const sides = SIDE_GROUPS.filter(has);

  const group = (place: Place) =>
    has(place) && (
      <div key={place} className="flex flex-col items-center gap-2">
        <span className="text-xs font-medium text-soft">{t.people.places[place]}</span>
        <div className="flex flex-wrap justify-center gap-2">{at.get(place)!.map(chip)}</div>
      </div>
    );

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <section aria-label={t.people.views.tree} className="rounded-[24px] bg-card px-4 py-6 ring-1 ring-line md:px-8">
        {rows.map((row, index) => (
          <div key={row.generation}>
            {index > 0 && <div aria-hidden="true" className="mx-auto my-3 h-6 w-px bg-line" />}
            {row.generation === 0 ? (
              // The person remembered always exactly in the middle: two equal sides, brothers and
              // sisters on one, partners on the other, each leaning towards them.
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 md:gap-6">
                <div className="flex flex-wrap items-start justify-end gap-x-5 gap-y-3">
                  {group("cousins")}
                  {group("siblings")}
                </div>
                <div className="flex flex-col items-center gap-2 px-1">
                  <Avatar name={who} src={photo} size={80} className="ring-2 ring-glow/60" />
                  <span dir="auto" className="font-display text-xl leading-none">
                    {who}
                  </span>
                </div>
                <div className="flex flex-wrap items-start justify-start gap-x-5 gap-y-3">
                  {group("partners")}
                  {group("exPartners")}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-start justify-center gap-x-8 gap-y-4">{row.places.map(group)}</div>
            )}
          </div>
        ))}
      </section>

      {sides.length > 0 && (
        <aside className="space-y-4">
          {sides.map((place) => (
            <section key={place} className="rounded-[20px] bg-card p-4 ring-1 ring-line">
              <h3 className="mb-3 text-sm font-semibold">{t.people.places[place]}</h3>
              <div className="flex flex-wrap gap-2">{at.get(place)!.map(chip)}</div>
            </section>
          ))}
        </aside>
      )}
    </div>
  );
}

function chip(person: TreePerson) {
  return (
    <Link
      key={person.id}
      href={`/people/${person.id}`}
      className="flex items-center gap-2.5 rounded-full bg-paper py-1.5 pe-4 ps-1.5 ring-1 ring-line transition hover:ring-ink/30"
    >
      <Avatar name={person.name} src={person.face} size={36} />
      <span className="min-w-0 text-start leading-tight">
        <bdi className="block text-sm font-semibold">{person.name}</bdi>
        {person.shown && (
          <bdi dir="auto" className="block text-xs text-soft">
            {person.shown}
          </bdi>
        )}
      </span>
    </Link>
  );
}
