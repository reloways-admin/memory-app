"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDownIcon } from "./Icons";

/**
 * "More" in the top bar: the pages used less often (voices, places, shows), so the bar keeps to a
 * few words in every language and nothing is cut off. Marked while one of them is open.
 */
export function NavMore({ label, links }: { label: string; links: { href: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const active = links.some((link) => pathname.startsWith(link.href));
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((now) => !now)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={`flex items-center gap-1 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
          active ? "bg-ink text-paper" : "text-soft hover:bg-raised hover:text-ink"
        }`}
      >
        {active ? links.find((link) => pathname.startsWith(link.href))?.label : label}
        <ChevronDownIcon size={15} />
      </button>
      {open && (
        <div role="menu" aria-label={label} className="absolute start-0 top-11 z-50 min-w-44 overflow-hidden rounded-2xl bg-card p-1 shadow-[var(--shadow-lift)] ring-1 ring-line">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              role="menuitem"
              onClick={() => setOpen(false)}
              aria-current={pathname.startsWith(link.href) ? "page" : undefined}
              className={`block rounded-xl px-4 py-2.5 text-[15px] ${pathname.startsWith(link.href) ? "bg-raised font-semibold" : "hover:bg-raised"}`}
            >
              {link.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
