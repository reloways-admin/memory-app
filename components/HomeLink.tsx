"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ANCHOR_KEY } from "./UpClose";

/**
 * The place's name in the top bar: always to the top of the home page. Not back to the memory last
 * opened (components/UpClose.tsx keeps it for the way back from a memory), which made the name seem
 * to go nowhere.
 */
export function HomeLink({ title, className, children }: { title: string; className: string; children: ReactNode }) {
  const pathname = usePathname();
  return (
    <Link
      href="/"
      title={title}
      className={className}
      onClick={() => {
        try {
          window.sessionStorage.removeItem(ANCHOR_KEY);
        } catch {
          // Private browsing: nothing kept, nothing to clear.
        }
        if (pathname === "/") window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      }}
    >
      {children}
    </Link>
  );
}
