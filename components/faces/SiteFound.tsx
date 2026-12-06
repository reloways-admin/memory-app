import Link from "next/link";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { StampMark } from "../StampMark";

/**
 * On someone's page, for admins, one card for their photos and faces: where their photos stand
 * (lib/face-fix.ts: photoStamps), each count beside its mark as it shows on the photos below, and one
 * way on: Faces to confirm (app/faces), only their photos.
 */
export function SiteFound({ lang, personId, name, counts }: { lang: Lang; personId: string; name: string; counts: { confirmed: number; site: number; look: number } }) {
  const f = MESSAGES[lang].faces;
  const waiting = counts.look + counts.site;

  return (
    <section className="mt-5 max-w-2xl rounded-[20px] bg-card p-4 ring-1 ring-line sm:p-5">
      <h2 className="text-base font-semibold">{f.photosTitle(name)}</h2>
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-soft">
        <span className="inline-flex items-center gap-1.5"><StampMark kind="confirmed" />{f.countConfirmed(counts.confirmed)}</span>
        <span className="inline-flex items-center gap-1.5"><StampMark kind="site" />{f.countSite(counts.site)}</span>
        <span className="inline-flex items-center gap-1.5"><StampMark kind="look" />{f.countLook(counts.look)}</span>
      </p>
      {waiting > 0 ? (
        <Link href={`/faces?person=${personId}`} className="btn-primary mt-3 inline-block rounded-full px-4 py-2 text-sm font-medium">
          {f.confirmFacesOf(name, waiting)}
        </Link>
      ) : (
        <p className="mt-3 text-sm font-medium">{f.allSorted}</p>
      )}
    </section>
  );
}
