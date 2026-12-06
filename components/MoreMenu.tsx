/**
 * "More": the rarer things on a page, folded away so the page shows only what is used most. A plain
 * <details>, so it opens without script; open, it takes a row of its own and lists them one under
 * another (their own panels open in place).
 */
export function MoreMenu({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="group open:basis-full">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/30 [&::-webkit-details-marker]:hidden">
        {label}
        <span aria-hidden="true" className="text-xs transition-transform group-open:rotate-180">
          ▾
        </span>
      </summary>
      <div className="mt-3 flex flex-col items-start gap-2 rounded-[20px] bg-card p-3 ring-1 ring-line [&>div]:mt-0">{children}</div>
    </details>
  );
}
