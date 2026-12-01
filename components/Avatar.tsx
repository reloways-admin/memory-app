/**
 * A member's round photo next to what they wrote. Without a photo: the first letter of the name,
 * quietly, on a soft circle. Decorative (the name is always written beside it), so no alt text.
 */
export function Avatar({ name, src, size = 36, className = "" }: { name: string | null; src: string | null; size?: number; className?: string }) {
  const box = { width: size, height: size };
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt="" referrerPolicy="no-referrer" loading="lazy" style={box} className={`shrink-0 rounded-full bg-raised object-cover ring-1 ring-line ${className}`} />
    );
  }
  const letter = Array.from((name ?? "").trim())[0]?.toLocaleUpperCase() ?? "";
  return (
    <span
      aria-hidden="true"
      style={{ ...box, fontSize: Math.round(size * 0.42) }}
      className={`grid shrink-0 select-none place-items-center rounded-full bg-raised font-semibold text-soft ring-1 ring-line ${className}`}
    >
      {letter}
    </span>
  );
}
