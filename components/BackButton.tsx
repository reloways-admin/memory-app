"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { canGoBack } from "./RouteTransition";

/**
 * The way back from a page inside a section, as in a phone app and as in Mein Wortschatz: a round
 * button with an arrow pointing left, no words beside it, at the far end of the title's row (on
 * the left in Hebrew, on the right in German and English). After coming from another page in the
 * app it goes back there, like a phone's back; otherwise to the page above.
 */
export function BackButton({ href, label }: { href: string; label: string }) {
  const router = useRouter();
  return (
    <Link
      href={href}
      data-nav="back"
      aria-label={label}
      title={label}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        if (canGoBack()) {
          // The browser's back: its popstate decides between a pan back and a fade (RouteTransition).
          event.preventDefault();
          router.back();
        }
      }}
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-card text-ink shadow-[0_1px_2px_rgb(0_0_0/0.06)] ring-1 ring-line transition-colors hover:bg-raised"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14.5 6l-6 6 6 6" />
      </svg>
    </Link>
  );
}

/** A page title with the way back across from it. */
export function TitleRow({ title, back, className = "font-display text-4xl font-medium" }: { title: string; back: { href: string; label: string }; className?: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <h1 dir="auto" className={`min-w-0 ${className}`}>
        {title}
      </h1>
      <BackButton href={back.href} label={back.label} />
    </div>
  );
}
