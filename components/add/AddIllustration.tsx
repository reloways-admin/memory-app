/**
 * The small drawing at the top of the "+" page: a photo going from a phone into the album. One
 * line in the ink colour and the place's warm light, nothing more (no candles or doves).
 */
export function AddIllustration({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 320 120" role="img" aria-hidden="true" className={`text-ink rtl:-scale-x-100 ${className}`}>
      <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="34" y="16" width="62" height="98" rx="14" />
        <rect x="44" y="32" width="42" height="34" rx="6" strokeWidth="1.6" />
        <path d="M48 60 58 48 66 56 72 50 82 60" strokeWidth="1.6" />
        <circle cx="76" cy="40" r="3" strokeWidth="1.6" />
        <path d="M60 104h10" strokeWidth="1.6" />
      </g>
      <g fill="none" stroke="var(--ink-soft)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M104 56C140 28 170 28 196 44" strokeDasharray="4 6" />
        <path d="m189 36 8 9-11 3" />
      </g>
      <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <rect x="214" y="38" width="66" height="54" rx="10" fill="var(--card)" transform="rotate(-8 247 65)" />
        <rect x="206" y="42" width="66" height="54" rx="10" fill="var(--card)" transform="rotate(4 239 69)" />
        <path d="M214 84 226 70 236 78 244 70 262 86" fill="none" transform="rotate(4 239 69)" />
      </g>
      <circle cx="276" cy="28" r="6" fill="var(--glow)" />
    </svg>
  );
}
