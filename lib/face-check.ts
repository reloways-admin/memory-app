import { KNOWN_EACH, recognise, type Pattern } from "./faces";

/**
 * How well the site tells people apart (app/faces-check, admins only), measured on the faces named
 * by hand: each is taken as if its photo were being added now, with only the faces named on other
 * photos to go by, and the site says who it is (lib/faces.ts: recognise), as it does when photos are
 * added. Counted: who it would fill in, right or wrong; who it would ask about, right or wrong; and
 * the faces it would say nothing about.
 */

export type CheckFace = { memoryId: string; personId: string; pattern: Pattern; score: number | null; /** When it was named, for the latest KNOWN_EACH. */ at: number };

export type Tally = { faces: number; sureRight: number; sureWrong: number; askRight: number; askWrong: number };
export type CheckResult = Tally & { people: (Tally & { personId: string })[] };

const empty = (): Tally => ({ faces: 0, sureRight: 0, sureWrong: 0, askRight: 0, askWrong: 0 });

export function checkRules(named: CheckFace[], each = KNOWN_EACH): CheckResult {
  const byPerson = new Map<string, CheckFace[]>();
  for (const face of named) byPerson.set(face.personId, [...(byPerson.get(face.personId) ?? []), face]);
  for (const list of byPerson.values()) list.sort((a, b) => b.at - a.at);
  const all = empty();
  const people = new Map<string, Tally>();
  for (const face of named) {
    const own = byPerson.get(face.personId) ?? [];
    // Only someone also named on another photo can be recognised at all.
    if (!own.some((other) => other.memoryId !== face.memoryId)) continue;
    const known = new Map<string, Pattern[]>();
    for (const [personId, list] of byPerson) {
      const patterns = list.filter((other) => other.memoryId !== face.memoryId).slice(0, each).map((other) => other.pattern);
      if (patterns.length) known.set(personId, patterns);
    }
    const [who] = recognise([face], known);
    const tally = people.get(face.personId) ?? empty();
    for (const t of [all, tally]) {
      t.faces += 1;
      if (who.sure) t[who.sure === face.personId ? "sureRight" : "sureWrong"] += 1;
      else if (who.ask) t[who.ask === face.personId ? "askRight" : "askWrong"] += 1;
    }
    people.set(face.personId, tally);
  }
  return { ...all, people: [...people.entries()].map(([personId, tally]) => ({ personId, ...tally })).sort((a, b) => b.faces - a.faces) };
}
