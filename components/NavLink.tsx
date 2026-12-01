"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** A link in the top bar, or a tab in the phone's bottom bar, marked while its page is open. */
export function NavLink({
  href,
  exact,
  tab,
  icon,
  children,
}: {
  href: string;
  exact?: boolean;
  tab?: boolean;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const timeline = href === "/" && (pathname === "/" || pathname.startsWith("/year") || pathname.startsWith("/undated") || pathname.startsWith("/m/"));
  const active = timeline || (exact ? pathname === href : href !== "/" && pathname.startsWith(href));
  if (tab) {
    return (
      <Link
        href={href}
        data-nav="tab"
        aria-current={active ? "page" : undefined}
        className={`flex flex-col items-center gap-0.5 py-1 font-medium ${active ? "text-ink" : "text-faint"}`}
      >
        {icon}
        <span>{children}</span>
      </Link>
    );
  }
  return (
    <Link
      href={href}
      data-nav="tab"
      aria-current={active ? "page" : undefined}
      className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
        active ? "bg-ink text-paper" : "text-soft hover:bg-raised hover:text-ink"
      }`}
    >
      {children}
    </Link>
  );
}
