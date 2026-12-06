import Link from "next/link";
import { notFound } from "next/navigation";
import { asc } from "drizzle-orm";
import { isAdmin } from "@/lib/auth";
import { onlyCalm } from "@/lib/calm";
import { people } from "@/lib/db/schema";
import { photosNotFound, photosToAsk, photosToConfirm } from "@/lib/face-fix";
import { knownFaces } from "@/lib/face-job";
import { groupList } from "@/lib/face-sweep";
import { FACES_TO_LEARN } from "@/lib/faces";
import { nameFor } from "@/lib/names";
import { mediaUrl, pageContext } from "@/lib/page";
import { TitleRow } from "@/components/BackButton";
import { PageTabs } from "@/components/PageTabs";
import { FaceGroups } from "@/components/faces/FaceGroups";
import { NotFound } from "@/components/faces/FaceFinder";
import { SiteGrid } from "@/components/faces/SiteGrid";
import { WhoQuestions } from "@/components/faces/WhoQuestions";

export const metadata = { title: "✓" };

type Step = "who" | "match" | "site";

/**
 * Faces to confirm: the one place where faces wait for a yes, in three steps, always in this order.
 * "Who is this?": the groups of unknown faces, named once (components/faces/FaceGroups.tsx).
 * "Don't match": the photos whose names and faces don't match yet, one face at a time
 * (components/faces/WhoQuestions.tsx; it was "Who's in the photo?", app/who).
 * "Marked by the site": the photos the site named someone on by itself, confirmed in one go
 * (components/faces/SiteGrid.tsx).
 * ?person= keeps to one person's photos (from their page); then the first step isn't there.
 * An admin has all three; anyone else only "Don't match", about the photos they added.
 */
export default async function FacesPage({ searchParams }: { searchParams: Promise<{ step?: string; person?: string }> }) {
  const asked = await searchParams;
  const { db, viewer, settings, lang, t, calm } = await pageContext();
  const admin = isAdmin(viewer);
  const f = t.faces;
  if (!settings.facesOn) {
    if (!admin) notFound();
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
        <TitleRow title={f.hubTitle} back={{ href: "/people", label: t.common.back }} />
        <p className="mt-6 text-soft">{f.off}</p>
        <Link href="/family?tab=ai" className="btn-primary mt-4 inline-block rounded-full px-5 py-2.5 text-sm font-medium">
          {f.turnOn}
        </Link>
      </div>
    );
  }
  if (onlyCalm(calm.ready, calm.access)) notFound();

  const everyone = await db.select({ id: people.id, name: people.name, names: people.names, out: people.faceOptOut }).from(people).orderBy(asc(people.name));
  const about = asked.person ? everyone.find((one) => one.id === asked.person && !one.out) : undefined;
  const nameOf = (id: string) => {
    const person = everyone.find((one) => one.id === id);
    return person ? nameFor(person, lang) : "";
  };
  const [groups, toAsk, toConfirm] = await Promise.all([
    admin && !about ? groupList(db) : Promise.resolve([]),
    photosToAsk(db, admin ? null : viewer.id, 400, about?.id),
    admin ? photosToConfirm(db, about?.id) : Promise.resolve({ total: 0, photos: [] }),
  ]);

  // The steps there are here, in their order; the one asked for, else the first with something in it.
  const steps: { key: Step; label: string; badge: number }[] = admin
    ? [
        ...(about ? [] : [{ key: "who" as const, label: f.stepWho, badge: groups.length }]),
        { key: "match", label: f.stepMatch, badge: toAsk.length },
        { key: "site", label: f.stepSite, badge: toConfirm.total },
      ]
    : [{ key: "match", label: f.stepMatch, badge: toAsk.length }];
  const step: Step = steps.find((one) => one.key === asked.step)?.key ?? steps.find((one) => one.badge > 0)?.key ?? "match";
  const hrefOf = (key: Step, person = about?.id) => `/faces?step=${key}${person ? `&person=${person}` : ""}`;

  // "Don't match", for an admin looking at everyone: the people named on whole uploads where their face isn't found, to take off in one go.
  const bulk =
    admin && step === "match" && !about
      ? (
          await Promise.all(
            [...(await knownFaces(db)).entries()]
              .filter(([, own]) => own.length >= FACES_TO_LEARN)
              .map(async ([personId, own]) => ({ personId, n: (await photosNotFound(db, personId, own)).length })),
          )
        )
          .filter((row) => row.n > 0)
          .sort((a, b) => b.n - a.n)
      : [];
  const options = everyone.filter((person) => !person.out).map((person) => ({ id: person.id, name: nameFor(person, lang) }));
  const line = "flex items-center justify-between gap-3 border-t border-line py-2.5 text-sm first:border-t-0";

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <TitleRow title={f.hubTitle} back={{ href: about ? `/people/${about.id}` : "/people", label: t.common.back }} />
      <p className="mt-2 max-w-prose text-sm text-soft md:text-base">{admin ? f.hubHelp : f.whoHelp}</p>
      {about && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="rounded-full bg-glow-soft px-3 py-1 font-medium">{f.onlyOf(nameOf(about.id))}</span>
          <Link href={hrefOf(step === "site" ? "site" : "match", "")} className="text-soft underline underline-offset-2 hover:text-ink">
            {f.allPeople}
          </Link>
        </p>
      )}
      {!settings.facesAuto && admin && <p className="mt-3 max-w-prose rounded-[14px] bg-raised px-4 py-3 text-sm text-soft">{f.autoOff}</p>}
      {steps.length > 1 && <PageTabs label={f.hubSteps} active={step} tabs={steps.map((one) => ({ key: one.key, label: one.label, href: hrefOf(one.key), badge: one.badge }))} />}

      {step === "who" && <FaceGroups lang={lang} people={options} groups={groups} />}

      {step === "match" && (
        <>
          {admin && <p className="mt-6 max-w-prose text-sm text-soft">{f.whoHelp}</p>}
          {toAsk.length > 0 ? <p className="mt-2 text-sm font-medium">{f.whoCount(toAsk.length)}</p> : <p className="mt-6 text-soft">{f.nothingHere}</p>}
          <WhoQuestions
            lang={lang}
            people={options}
            photos={toAsk.flatMap((photo) => {
              const src = mediaUrl(photo.full);
              return src ? [{ memoryId: photo.memoryId, src, width: photo.width, height: photo.height, faces: photo.faces, options: photo.options, extras: photo.extras }] : [];
            })}
          />
          {admin && about && <NotFound lang={lang} personId={about.id} name={nameOf(about.id)} named={0} />}
          {bulk.length > 0 && (
            <section className="mt-10">
              <h2 className="text-lg font-semibold">{f.mismatchTitle}</h2>
              <div className="mt-3 rounded-[20px] bg-card px-5 py-2 ring-1 ring-line">
                {bulk.map((row) => (
                  <Link key={row.personId} href={hrefOf("match", row.personId)} className={`${line} hover:text-glow`}>
                    <span>{f.mismatchLine(nameOf(row.personId), row.n)}</span>
                    <span aria-hidden="true">›</span>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {step === "site" && (
        <SiteGrid
          lang={lang}
          total={toConfirm.total}
          items={toConfirm.photos.flatMap((photo) => {
            const thumb = mediaUrl(photo.thumb);
            const names = photo.autoIds.map(nameOf).filter(Boolean).join(", ");
            return thumb ? [{ id: photo.memoryId, thumb, label: photo.title || photo.text.slice(0, 80) || names, names }] : [];
          })}
        />
      )}

      {about && (
        <p className="mt-10 text-sm">
          <Link href={`/people/${about.id}/faces`} className="text-soft underline-offset-2 hover:text-ink hover:underline">
            {f.findMoreOf(nameOf(about.id))}
          </Link>
        </p>
      )}
    </div>
  );
}
