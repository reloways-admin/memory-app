/**
 * The drawings on the two voice cards of the Add page, drawn in the app's own colors (so they
 * follow light and dark): the round record button with its soft rings, and a recording's row.
 */
export function VoiceArt({ kind }: { kind: "record" | "audio" | "chat" }) {
  const bars = [18, 30, 46, 64, 40, 78, 56, 92, 70, 48, 84, 60, 38, 72, 52, 30, 58, 42, 24, 36, 20];
  return (
    <svg viewBox="0 0 720 480" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="h-full w-full lg:aspect-[3/2] lg:h-auto">
      <rect width="720" height="480" fill="var(--glow-soft)" />
      {kind === "chat" ? (
        <g>
          <path d="M130 120h300a36 36 0 0 1 36 36v70a36 36 0 0 1-36 36H190l-44 34v-34h-16a36 36 0 0 1-36-36v-70a36 36 0 0 1 36-36Z" fill="var(--card)" />
          <circle cx="170" cy="191" r="30" fill="var(--glow)" />
          <path d="M162 176v30l24-15Z" fill="var(--glow-ink)" />
          {bars.slice(0, 11).map((h, i) => (
            <rect key={i} x={222 + i * 19} y={191 - h * 0.45} width="8" height={h * 0.9} rx="4" fill="var(--glow)" opacity={0.9} />
          ))}
          <path d="M600 250H330a32 32 0 0 0-32 32v52a32 32 0 0 0 32 32h214l40 30v-30h16a32 32 0 0 0 32-32v-52a32 32 0 0 0-32-32Z" fill="var(--ink)" opacity="0.08" />
          <rect x="330" y="290" width="200" height="14" rx="7" fill="var(--ink)" opacity="0.18" />
          <rect x="330" y="318" width="140" height="14" rx="7" fill="var(--ink)" opacity="0.12" />
        </g>
      ) : kind === "record" ? (
        <g>
          <circle cx="250" cy="240" r="150" fill="var(--glow)" opacity="0.1" />
          <circle cx="250" cy="240" r="118" fill="var(--glow)" opacity="0.16" />
          <circle cx="250" cy="240" r="86" fill="var(--glow)" />
          <g fill="none" stroke="var(--glow-ink)" strokeWidth="9" strokeLinecap="round">
            <rect x="229" y="186" width="42" height="74" rx="21" />
            <path d="M206 236a44 44 0 0 0 88 0M250 280v22" />
          </g>
          {bars.slice(0, 13).map((h, i) => (
            <rect key={i} x={410 + i * 20} y={240 - h * 0.9} width="9" height={h * 1.8} rx="4.5" fill="var(--glow)" opacity={0.95 - i * 0.05} />
          ))}
        </g>
      ) : (
        <g>
          <rect x="70" y="150" width="580" height="180" rx="40" fill="var(--card)" />
          <circle cx="160" cy="240" r="46" fill="var(--ink)" />
          <path d="M147 215v50l40-25Z" fill="var(--card)" />
          {bars.map((h, i) => (
            <rect key={i} x={236 + i * 16} y={240 - h * 0.6} width="7" height={h * 1.2} rx="3.5" fill="var(--ink)" opacity={i < 7 ? 0.85 : 0.22} />
          ))}
          <rect x="580" y="230" width="44" height="20" rx="10" fill="var(--ink)" opacity="0.18" />
        </g>
      )}
    </svg>
  );
}
