"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { confirmPhotos } from "@/app/face-actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { StampMark } from "../StampMark";

type Item = { id: string; thumb: string; label: string; names: string };

/**
 * "Marked by the site" on Faces to confirm (app/faces): the photos the site named someone on by
 * itself. All are ticked as right, the ones you're unsure of are untapped, and the rest are confirmed
 * in one go (app/face-actions.ts: confirmPhotos). Each can be opened on its faces, and back returns
 * here. Under each photo, who the site named on it.
 */
export function SiteGrid({ lang, items, total }: { lang: Lang; items: Item[]; total: number }) {
  const f = MESSAGES[lang].faces;
  const router = useRouter();
  const [skip, setSkip] = useState<string[]>([]);
  const [done, setDone] = useState<string[]>([]);
  const [pending, start] = useTransition();
  // Many at once go in parts (the server takes up to 50 photos a call), and the count moves as they go.
  const [sent, setSent] = useState<number | null>(null);
  const left = items.filter((item) => !done.includes(item.id));
  const chosen = left.filter((item) => !skip.includes(item.id));
  const flip = (id: string) => setSkip((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));

  if (!left.length) return <p className="mt-6 text-soft">{f.scanEmpty}</p>;

  return (
    <section className="mt-6">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <StampMark kind="site" />
        {f.scanSiteTitle(Math.max(total - (items.length - left.length), left.length))}
      </h2>
      <p className="mt-1 max-w-prose text-sm text-soft">{f.scanSiteHelp}</p>
      <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
        {left.map((item) => {
          const off = skip.includes(item.id);
          return (
            <div key={item.id} className="min-w-0">
              <div className={`relative overflow-hidden rounded-[12px] transition ${off ? "opacity-45 ring-1 ring-line" : "ring-2 ring-ink"}`}>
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
              {item.names && <p className="mt-1 truncate px-0.5 text-xs text-soft">{item.names}</p>}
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
  );
}
