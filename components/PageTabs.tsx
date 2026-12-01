import Link from "next/link";

/**
 * Tabs across the whole width of a page (Manage, My settings): each tab is its own address
 * (?tab=…), so going back returns to it. Marked data-nav="tab", so the page doesn't slide.
 */
export function PageTabs({
  label,
  active,
  tabs,
}: {
  label: string;
  active: string;
  tabs: { key: string; label: string; href: string; badge?: number }[];
}) {
  return (
    <nav
      aria-label={label}
      className="mt-6 grid gap-1 rounded-full bg-card p-1 ring-1 ring-line"
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
      {tabs.map((tab) => {
        const on = tab.key === active;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            data-nav="tab"
            aria-current={on ? "page" : undefined}
            className={`flex min-w-0 items-center justify-center gap-1.5 rounded-full px-2 py-2.5 text-[13px] font-medium transition-colors sm:text-sm ${
              on ? "bg-ink text-paper" : "text-soft hover:bg-raised hover:text-ink"
            }`}
          >
            <span className="truncate">{tab.label}</span>
            {!!tab.badge && (
              <span className={`grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] tabular-nums ${on ? "bg-paper text-ink" : "bg-glow text-glow-ink"}`}>
                {tab.badge}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
