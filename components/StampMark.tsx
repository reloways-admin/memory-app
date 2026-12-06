/** A photo's stamp as a small round mark: ✓ dark (a person confirmed), ✓ light (the site checked), ? (needs a look). */
export function StampMark({ kind, meaning, className = "" }: { kind: "confirmed" | "site" | "look"; meaning?: string; className?: string }) {
  const look = kind === "look" ? "bg-glow text-ink" : kind === "confirmed" ? "bg-ink text-paper" : "bg-paper/90 text-ink/70 ring-1 ring-line";
  return (
    <span title={meaning} aria-label={meaning} aria-hidden={meaning ? undefined : true} className={`grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-xs font-semibold ${look} ${className}`}>
      {kind === "look" ? "?" : "✓"}
    </span>
  );
}
