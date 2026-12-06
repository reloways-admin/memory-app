import { notFound } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { trialComparison, trialProgress } from "@/lib/face-trial";
import type { Score } from "@/lib/face-trial-eval";
import { pageContext } from "@/lib/page";
import { TitleRow } from "@/components/BackButton";

export const metadata = { title: "Faces trial" };
// Comparing a few thousand faces with each other takes a few seconds.
export const maxDuration = 120;

/**
 * The quiet trial of the second face model, for admins only and linked from nowhere (lib/face-trial.ts):
 * how far it has looked, and how both models do on the faces already named by hand. A working page
 * for deciding whether to switch, in English only; it goes once the decision is made.
 */
export default async function FacesTrialPage() {
  const { db, viewer } = await pageContext();
  if (!isAdmin(viewer)) notFound();
  const [progress, result] = await Promise.all([trialProgress(db), trialComparison(db)]);
  const percent = (n: number) => `${Math.round(n * 1000) / 10}%`;
  const row = (label: string, old: string, trial: string) => (
    <tr className="border-t border-line">
      <td className="py-2 pe-4 text-soft">{label}</td>
      <td className="py-2 pe-4 tabular-nums">{old}</td>
      <td className="py-2 tabular-nums font-medium">{trial}</td>
    </tr>
  );
  const sure = (score: Score, key: "sure99" | "sure98") => `${percent(score[key].share)} (within ${Math.round(score[key].within * 1000) / 1000})`;
  return (
    <main className="mx-auto max-w-3xl px-5 pb-24 pt-6" dir="ltr" lang="en">
      <TitleRow title="Faces trial" back={{ href: "/family?tab=ai", label: "Back" }} />
      <p className="mt-3 text-soft">
        A second face model (YuNet + FaceNet-512) looks at the photos quietly on the server. Nothing anyone sees uses it. Below, both models on the faces named by hand.
      </p>

      <h2 className="mt-8 text-lg font-medium">Progress</h2>
      <p className="mt-2 tabular-nums">
        {progress.looked} of {progress.photos} photos looked at · {progress.faces} faces found · {progress.failed} could not be read · about {progress.msEach} ms a photo
      </p>

      <h2 className="mt-8 text-lg font-medium">On the faces named by hand</h2>
      <p className="mt-2 text-sm text-soft">
        {result.paired} of {result.named} named faces (on photos looked at so far) were found by the new model at the same spot, and are compared below. Every named face was first
        found by the old model, and many were named from its own suggestions, so this test leans towards the old model.
      </p>
      <table className="mt-4 w-full text-sm">
        <thead>
          <tr className="text-start text-soft">
            <th className="pb-2 pe-4 text-start font-normal" />
            <th className="pb-2 pe-4 text-start font-normal">Old (face-api)</th>
            <th className="pb-2 text-start font-normal">New (FaceNet-512)</th>
          </tr>
        </thead>
        <tbody>
          {row("Faces asked about", String(result.old.asked), String(result.trial.asked))}
          {row("Nearest face on another photo is the same person", percent(result.old.right), percent(result.trial.right))}
          {row("Could be named without asking, 99% right", sure(result.old, "sure99"), sure(result.trial, "sure99"))}
          {row("Could be named without asking, 98% right", sure(result.old, "sure98"), sure(result.trial, "sure98"))}
          {row("Small faces: right", `${result.small.oldRight} of ${result.small.asked}`, `${result.small.trialRight} of ${result.small.asked}`)}
          {row("Right only with this model", String(result.onlyOld), String(result.onlyTrial))}
        </tbody>
      </table>

      <h2 className="mt-8 text-lg font-medium">By person</h2>
      <table className="mt-4 w-full text-sm">
        <thead>
          <tr className="text-soft">
            <th className="pb-2 pe-4 text-start font-normal">Person</th>
            <th className="pb-2 pe-4 text-start font-normal">Faces</th>
            <th className="pb-2 pe-4 text-start font-normal">Old right</th>
            <th className="pb-2 text-start font-normal">New right</th>
          </tr>
        </thead>
        <tbody>
          {result.people.slice(0, 20).map((person) => (
            <tr key={person.personId} className="border-t border-line">
              <td className="py-2 pe-4">{result.names[person.personId] ?? "?"}</td>
              <td className="py-2 pe-4 tabular-nums">{person.faces}</td>
              <td className="py-2 pe-4 tabular-nums">{percent(person.oldRight / Math.max(1, person.faces))}</td>
              <td className="py-2 tabular-nums font-medium">{percent(person.trialRight / Math.max(1, person.faces))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
