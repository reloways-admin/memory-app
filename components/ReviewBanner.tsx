"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * On every page, under the top bar, while photos I brought in wait for me: how many, that only I
 * see them until I publish them, and a button straight to them. Not on the review page itself or
 * the import page, which say it in their own place.
 */
export function ReviewBanner({ count, text, note, cta }: { count: number; text: string; note: string; cta: string }) {
  const pathname = usePathname();
  if (count === 0 || pathname.startsWith("/inbox") || pathname.startsWith("/import")) return null;
  return (
    <div data-chrome className="border-b border-glow/30 bg-glow-soft" role="status">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 md:px-8">
        <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-glow opacity-60 motion-reduce:hidden" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-glow" />
        </span>
        <p className="min-w-0 flex-1 text-sm">
          <strong className="font-semibold">{text}</strong> <span className="text-soft">{note}</span>
        </p>
        <Link href="/inbox" className="btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium">
          {cta}
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="rtl:-scale-x-100">
            <path d="M9 5l7 7-7 7" />
          </svg>
        </Link>
      </div>
    </div>
  );
}
