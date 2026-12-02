import { parseDate } from "@/lib/dates";

/**
 * The person's name over the line of their years: born on one end, died on the other, and a
 * small warm light where the line ends. Used on the doors into the place (setup, sign-in,
 * invitation), so the first thing anyone sees is who this place is for.
 */
export function LifeLine({
  eyebrow,
  name,
  born,
  died,
  size = "lg",
  placeholder,
  photo,
}: {
  eyebrow?: string;
  name: string;
  born: string | null;
  died: string | null;
  size?: "md" | "lg";
  /** Shown faintly while there is no name yet (the setup preview). */
  placeholder?: string;
  /** Their photo above the name: the one chosen for invitations (app/p/[file]), which opens without signing in. */
  photo?: string | null;
}) {
  const from = parseDate(born).year;
  const to = parseDate(died).year;
  const hasYears = from !== null || to !== null;
  return (
    <div className="text-center">
      {photo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photo}
          alt={name}
          className={`mx-auto mb-5 rounded-full object-cover shadow-[var(--shadow)] ring-4 ring-card ${size === "lg" ? "h-32 w-32" : "h-24 w-24"}`}
        />
      )}
      {eyebrow && <p className="text-[11px] font-semibold tracking-[0.22em] text-soft uppercase rtl:text-sm rtl:tracking-normal">{eyebrow}</p>}
      <p
        dir="auto"
        className={`font-display break-words ${size === "lg" ? "mt-3 text-[clamp(3rem,14vw,5.5rem)] leading-[0.95]" : "mt-2 text-4xl leading-none"} ${name ? "" : "text-faint"}`}
      >
        {name || placeholder}
      </p>
      {hasYears && (
        <div dir="ltr" className={`mx-auto flex items-center gap-3 font-medium tabular-nums text-soft ${size === "lg" ? "mt-6 max-w-xs text-base" : "mt-4 max-w-[15rem] text-sm"}`}>
          <span>{from ?? "?"}</span>
          <span className="relative h-px flex-1 bg-gradient-to-r from-line via-faint/60 to-glow">
            <span className="absolute -top-[3.5px] right-0 h-2 w-2 rounded-full bg-glow shadow-[0_0_14px_3px_var(--glow)]" />
          </span>
          {to !== null ? <span>{to}</span> : <span className="w-6" aria-hidden="true" />}
        </div>
      )}
    </div>
  );
}
