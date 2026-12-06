"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { AutoCheck } from "./AutoCheck";

/**
 * On someone's page, for admins, one card for their photos and faces: where their photos stand
 * (lib/face-fix.ts: photoStamps), and the one or two things to do next: go through what the site
 * found by itself (components/faces/AutoCheck.tsx, right here: tap the wrong ones, the rest are
 * confirmed), and answer the open questions ("Who's in the photo?", only theirs). Showing only the
 * photos that need a look is a quiet link under it.
 */
export function SiteFound({
  lang,
  personId,
  name,
  count,
  counts,
  lookOnly,
}: {
  lang: Lang;
  personId: string;
  name: string;
  /** Faces the site named for them by itself that nobody checked yet. */
  count: number;
  counts: { confirmed: number; site: number; look: number };
  lookOnly: boolean;
}) {
  const f = MESSAGES[lang].faces;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const sorted = count === 0 && counts.look === 0;

  return (
    <section className="mt-5 max-w-2xl rounded-[20px] bg-card p-4 ring-1 ring-line sm:p-5">
      <h2 className="text-base font-semibold">{f.photosTitle(name)}</h2>
      <p className="mt-1 text-sm text-soft">{f.stampCounts(counts.confirmed, counts.site, counts.look)}</p>
      {sorted ? (
        <p className="mt-3 text-sm font-medium">{f.allSorted}</p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {count > 0 && !open && (
            <button type="button" onClick={() => setOpen(true)} className="btn-primary rounded-full px-4 py-2 text-sm font-medium">
              {f.checkN(count)}
            </button>
          )}
          {counts.look > 0 && (
            <Link href={`/who?person=${personId}`} className={`${count > 0 ? "bg-card ring-1 ring-line hover:ring-ink/30" : "btn-primary"} rounded-full px-4 py-2 text-sm font-medium`}>
              {f.answerN(counts.look)}
            </Link>
          )}
        </div>
      )}
      {(counts.look > 0 || lookOnly) && (
        <Link href={lookOnly ? `/people/${personId}` : `/people/${personId}?look=1`} className="mt-3 inline-block text-sm text-soft underline underline-offset-2 hover:text-ink">
          {lookOnly ? f.stampShowAll : f.stampLookOnly}
        </Link>
      )}
      {open && (
        <AutoCheck
          lang={lang}
          personId={personId}
          name={name}
          backLabel={f.siteFoundClose}
          onNamed={() => router.refresh()}
          onBack={() => {
            setOpen(false);
            router.refresh();
          }}
        />
      )}
    </section>
  );
}
