import { notFound } from "next/navigation";
import { and, eq, isNotNull } from "drizzle-orm";
import { isAdmin } from "@/lib/auth";
import { faces, people } from "@/lib/db/schema";
import { checkRules, type CheckFace, type Tally } from "@/lib/face-check";
import { faceProgress } from "@/lib/face-job";
import { decodePattern } from "@/lib/face-model";
import { AUTO_AFTER, FACES_TO_LEARN, SAME_FACE, SURE_FACE } from "@/lib/faces";
import { pageContext } from "@/lib/page";
import { TitleRow } from "@/components/BackButton";

export const metadata = { title: "Faces check" };
// Comparing a few thousand faces with each other takes a few seconds.
export const maxDuration = 120;

/**
 * For admins only and linked from nowhere (lib/face-check.ts): how far the looking for faces has
 * come, and how the site would do on the faces already named by hand if their photos were added now.
 * A working page for setting how sure the site must be, in English only.
 */
export default async function FacesCheckPage() {
  const { db, viewer } = await pageContext();
  if (!isAdmin(viewer)) notFound();
  const [progress, rows] = await Promise.all([
    faceProgress(db),
    db
      .select({ memoryId: faces.memoryId, personId: faces.personId, pattern: faces.pattern, score: faces.score, at: faces.createdAt, name: people.name })
      .from(faces)
      .innerJoin(people, eq(people.id, faces.personId))
      .where(and(isNotNull(faces.pattern), eq(faces.auto, false), eq(people.faceOptOut, false))),
  ]);
  const names = new Map(rows.map((row) => [row.personId!, row.name]));
  const named: CheckFace[] = rows.flatMap((row) => {
    const pattern = row.pattern ? decodePattern(row.pattern) : null;
    return pattern?.length && row.personId ? [{ memoryId: row.memoryId, personId: row.personId, pattern, score: row.score, at: row.at.getTime() }] : [];
  });
  const result = checkRules(named);
  const percent = (n: number, of: number) => (of ? `${Math.round((n / of) * 1000) / 10}%` : "–");
  const cells = (t: Tally) => (
    <>
      <td className="py-2 pe-4 tabular-nums">{t.faces}</td>
      <td className="py-2 pe-4 tabular-nums">
        {t.sureRight + t.sureWrong} <span className="text-soft">({percent(t.sureRight + t.sureWrong, t.faces)})</span>
      </td>
      <td className="py-2 pe-4 tabular-nums">{t.sureWrong}</td>
      <td className="py-2 pe-4 tabular-nums">
        {t.askRight + t.askWrong} <span className="text-soft">({t.askWrong} wrong)</span>
      </td>
      <td className="py-2 tabular-nums">{t.faces - t.sureRight - t.sureWrong - t.askRight - t.askWrong}</td>
    </>
  );
  const head = (
    <tr className="text-soft">
      <th className="pb-2 pe-4 text-start font-normal" />
      <th className="pb-2 pe-4 text-start font-normal">Faces</th>
      <th className="pb-2 pe-4 text-start font-normal">Filled in</th>
      <th className="pb-2 pe-4 text-start font-normal">Of those wrong</th>
      <th className="pb-2 pe-4 text-start font-normal">Asked</th>
      <th className="pb-2 text-start font-normal">Nothing said</th>
    </tr>
  );
  return (
    <main className="mx-auto max-w-3xl px-5 pb-24 pt-6" dir="ltr" lang="en">
      <TitleRow title="Faces check" back={{ href: "/family?tab=ai", label: "Back" }} />

      <h2 className="mt-8 text-lg font-medium">Looking for faces</h2>
      <p className="mt-2 tabular-nums">
        {progress.looked} of {progress.photos} photos looked at · {progress.faces} faces found · {progress.failed} could not be read · about {progress.msEach} ms a photo
      </p>

      <h2 className="mt-8 text-lg font-medium">If the photos with named faces were added now</h2>
      <p className="mt-2 text-sm text-soft">
        Each face named by hand, with only the faces named on other photos to go by. Filled in: near at least a tenth of the person&apos;s faces (within {SURE_FACE}), nearer
        theirs than anyone else&apos;s, for people with {AUTO_AFTER} or more named. Asked: nearest within {SAME_FACE}, for people with {FACES_TO_LEARN} or more named. A wrong one
        can also be a face named wrongly by hand.
      </p>
      <table className="mt-4 w-full text-sm">
        <thead>{head}</thead>
        <tbody>
          <tr className="border-t border-line font-medium">
            <td className="py-2 pe-4">All</td>
            {cells(result)}
          </tr>
          {result.people.slice(0, 20).map((person) => (
            <tr key={person.personId} className="border-t border-line">
              <td className="py-2 pe-4">{names.get(person.personId) ?? "?"}</td>
              {cells(person)}
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
