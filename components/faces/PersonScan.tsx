"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { confirmPhotos } from "@/app/face-actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { StampMark } from "../StampMark";

type Item = { id: string; thumb: string; label: string };

/**
 * Going through someone's photos (their page with ?scan=1, admins): a process of its own, apart from
 * browsing. The photos that need a look open straight on their faces, and back comes here to the same
 * place; the photos the site checked are all ticked as right, the ones you're unsure of are untapped,
 * and the rest are confirmed in one go (app/face-actions.ts: confirmPhotos). Each can also be opened.
 */
export function PersonScan({ lang, look, site }: { lang: Lang; look: Item[]; site: Item[] }) {
  const f = MESSAGES[lang].faces;
  const router = useRouter();
  const [skip, setSkip] = useState<string[]>([]);
  const [done, setDone] = useState<string[]>([]);
  const [pending, start] = useTransition();
  // Many at once go in parts (the server takes up to 50 photos a call), and the count moves as they go.
  const [sent, setSent] = useState<number | null>(null);
  const left = site.filter((item) => !done.includes(item.id));
  const chosen = left.filter((item) => !skip.includes(item.id));
  const flip = (id: string) => setSkip((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));

  if (!look.length && !left.length) return <p className="mt-2 text-soft">{f.scanEmpty}</p>;

  return (
    <div className="flex flex-col gap-10">
      {look.length > 0 && (
        <section>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <StampMark kind="look" />
            {f.scanLookTitle(look.length)}
          </h2>
          <p className="mt-1 text-sm text-soft">{f.scanLookHelp}</p>
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
            {look.map((item) => (
              <Link key={item.id} href={`/m/${item.id}/faces`} aria-label={item.label} className="overflow-hidden rounded-[12px] ring-1 ring-line hover:ring-2 hover:ring-glow">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.thumb} alt="" loading="lazy" decoding="async" className="aspect-square w-full object-cover" />
              </Link>
            ))}
          </div>
        </section>
      )}
      {left.length > 0 && (
        <section>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <StampMark kind="site" />
            {f.scanSiteTitle(left.length)}
          </h2>
          <p className="mt-1 text-sm text-soft">{f.scanSiteHelp}</p>
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
            {left.map((item) => {
              const off = skip.includes(item.id);
              return (
                <div key={item.id} className={`relative overflow-hidden rounded-[12px] transition ${off ? "opacity-45 ring-1 ring-line" : "ring-2 ring-ink"}`}>
                  <button type="button" aria-pressed={!off} aria-label={`${item.label}: ${off ? f.scanNotSure : f.scanRight}`} onClick={() => flip(item.id)} className="block w-full">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={item.thumb} alt="" loading="lazy" decoding="async" className="aspect-square w-full object-cover" />
                  </button>
                  {!off && <StampMark kind="confirmed" className="pointer-events-none absolute start-1.5 top-1.5" />}
                  <Link
                    href={`/m/${item.id}/faces`}
                    aria-label={`${f.scanOpen}: ${item.label}`}
                    className="absolute bottom-1.5 end-1.5 grid h-7 w-7 place-items-center rounded-full bg-paper/90 text-sm text-ink ring-1 ring-line"
                  >
                    <span aria-hidden="true">↗</span>
                  </Link>
                </div>
              );
            })}
          </div>
          <div className="sticky bottom-24 z-10 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-card/95 p-3 shadow-[var(--shadow)] ring-1 ring-line backdrop-blur md:bottom-4">
            <span className="text-sm text-soft">{sent === null ? f.scanChosen(chosen.length, left.length) : f.scanSending(sent)}</span>
            <button
              type="button"
              disabled={pending || chosen.length === 0}
              onClick={() =>
                start(async () => {
                  const ids = chosen.map((item) => item.id);
                  for (let at = 0; at < ids.length; at += 50) {
                    const part = ids.slice(at, at + 50);
                    setSent(at);
                    if (!(await confirmPhotos(part)).ok) break;
                    setDone((now) => [...now, ...part]);
                  }
                  setSent(null);
                  setSkip([]);
                  router.refresh();
                })
              }
              className="btn-primary rounded-full px-5 py-2.5 text-sm font-medium disabled:opacity-50"
            >
              {f.scanConfirm(chosen.length)}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
