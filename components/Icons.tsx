import type { SVGProps } from "react";

type Props = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 20, children, ...rest }: Props & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const TimelineIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M5 4v16" />
    <circle cx="5" cy="7" r="1.6" fill="currentColor" />
    <circle cx="5" cy="17" r="1.6" fill="currentColor" />
    <path d="M9 7h10M9 12h7M9 17h10" />
  </Svg>
);

export const PeopleIcon = (p: Props) => (
  <Svg {...p}>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3 19c.8-3.2 3.2-5 6-5s5.2 1.8 6 5" />
    <circle cx="17" cy="9" r="2.4" />
    <path d="M16.5 14.2c2.2.3 3.8 1.9 4.5 4.3" />
  </Svg>
);

export const PlaceIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
    <circle cx="12" cy="10" r="2.3" />
  </Svg>
);

export const AskIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M12 3.5 13.6 8a2 2 0 0 0 1.3 1.3L19.5 11l-4.6 1.6a2 2 0 0 0-1.3 1.3L12 18.5l-1.6-4.6a2 2 0 0 0-1.3-1.3L4.5 11l4.6-1.6A2 2 0 0 0 10.4 8Z" />
    <path d="M19 3v3M17.5 4.5h3" />
  </Svg>
);

export const PlusIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);

export const HeartIcon = ({ filled, ...p }: Props & { filled?: boolean }) => (
  <Svg {...p}>
    <path
      d="M12 20s-7.5-4.4-7.5-10.1A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 7.5 2.6C19.5 15.6 12 20 12 20Z"
      fill={filled ? "currentColor" : "none"}
    />
  </Svg>
);

export const CommentIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M5 18.5V6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5v8a1.5 1.5 0 0 1-1.5 1.5H8Z" />
  </Svg>
);

export const MenuIcon = (p: Props) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="10" r="3" />
    <path d="M6.5 18.2c1.3-2 3.2-3 5.5-3s4.2 1 5.5 3" />
  </Svg>
);

export const ChevronIcon = ({ dir = "forward", ...p }: Props & { dir?: "forward" | "back" }) => (
  <Svg {...p} className={`${p.className ?? ""} ${dir === "back" ? "ltr:rotate-180" : "rtl:rotate-180"}`}>
    <path d="m9 6 6 6-6 6" />
  </Svg>
);

export const PlayIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M8 5.5v13l10-6.5Z" fill="currentColor" />
  </Svg>
);

export const EditIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17Z" />
  </Svg>
);

export const QuoteIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M9.5 7C6.5 8 5 10.5 5 14v3h4.5v-4.5H7c0-2 .9-3.4 2.5-4ZM18.5 7c-3 1-4.5 3.5-4.5 7v3h4.5v-4.5H16c0-2 .9-3.4 2.5-4Z" />
  </Svg>
);

export const CameraIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2h6l1.5 2h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5Z" />
    <circle cx="12" cy="13" r="3.5" />
  </Svg>
);

export const WallIcon = (p: Props) => (
  <Svg {...p}>
    <rect x="4" y="4" width="7" height="8" rx="1.5" />
    <rect x="13" y="4" width="7" height="5" rx="1.5" />
    <rect x="13" y="11" width="7" height="9" rx="1.5" />
    <rect x="4" y="14" width="7" height="6" rx="1.5" />
  </Svg>
);

export const StackIcon = (p: Props) => (
  <Svg {...p}>
    <rect x="7" y="7" width="13" height="13" rx="2.5" />
    <path d="M4 16V6.5A2.5 2.5 0 0 1 6.5 4H16" />
    <path d="m7 17 4-4 3 3 2-2 4 4" />
  </Svg>
);

export const AlbumIcon = (p: Props) => (
  <Svg {...p}>
    <rect x="4" y="3.5" width="16" height="17" rx="2.5" />
    <circle cx="10" cy="10" r="1.6" />
    <path d="m4.5 17 5-4.5 3.5 3 2-1.5 4.5 3.5" />
  </Svg>
);

export const UserIcon = (p: Props) => (
  <Svg {...p}>
    <circle cx="12" cy="8.5" r="3.5" />
    <path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />
  </Svg>
);

export const InboxIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M4 13.5 6.2 6.4A2 2 0 0 1 8.1 5h7.8a2 2 0 0 1 1.9 1.4L20 13.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" />
    <path d="M4 13.5h4.5a3.5 3.5 0 0 0 7 0H20" />
  </Svg>
);

export const ShowsIcon = (p: Props) => (
  <Svg {...p}>
    <rect x="3" y="5" width="18" height="13" rx="3" />
    <path d="m10.5 9.2 4 2.3-4 2.3Z" fill="currentColor" />
    <path d="M8 21h8" />
  </Svg>
);

/** A printed sheet with small photos on it (app/poster). */
export const PosterIcon = (p: Props) => (
  <Svg {...p}>
    <rect x="5" y="3" width="14" height="18" rx="2" />
    <path d="M8.5 7h3v3h-3zM12.5 7h3v3h-3zM8.5 11h3v3h-3zM12.5 11h3v3h-3z" />
    <path d="M9 17.5h6" />
  </Svg>
);

export const KeyIcon = (p: Props) => (
  <Svg {...p}>
    <circle cx="8" cy="15" r="4" />
    <path d="m11 12 8.5-8.5M16.5 6.5 19 9M14.5 8.5 16.5 10.5" />
  </Svg>
);

export const SignOutIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M14 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
    <path d="M10 8 6 12l4 4M6 12h9" />
  </Svg>
);

/** A speech bubble with a phone: "write on WhatsApp", drawn like the other icons (not WhatsApp's logo). */
export const WhatsAppIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M4.5 19.5 5.6 16A8 8 0 1 1 8.4 18.6Z" />
    <path d="M9.2 8.6c.3-.5.8-.5 1-.1l.6 1.3c.1.3 0 .6-.2.8l-.4.4c.5 1.1 1.4 2 2.5 2.5l.4-.4c.2-.2.5-.3.8-.2l1.3.6c.4.2.4.7-.1 1-.6.5-1.4.7-2.2.4a6.6 6.6 0 0 1-3.9-3.9c-.3-.8-.1-1.6.2-2.4Z" />
  </Svg>
);

export const PauseIcon = (p: Props) => (
  <Svg {...p}>
    <rect x="7" y="5.5" width="3.4" height="13" rx="1" fill="currentColor" stroke="none" />
    <rect x="13.6" y="5.5" width="3.4" height="13" rx="1" fill="currentColor" stroke="none" />
  </Svg>
);

export const MicIcon = (p: Props) => (
  <Svg {...p}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
  </Svg>
);

export const StopIcon = (p: Props) => (
  <Svg {...p}>
    <rect x="6.5" y="6.5" width="11" height="11" rx="2" />
  </Svg>
);

export const RedoIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
    <path d="M4 4v4h4" />
  </Svg>
);

export const CheckIcon = (p: Props) => (
  <Svg {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Svg>
);

/** A recording: three bars of a waveform (the nav and the timeline's furthest distance). */
export const VoiceIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2" />
  </Svg>
);

/** Everything about it: an i in a circle (a photo's details, as in a phone's gallery). */
export const InfoIcon = (p: Props) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5.5M12 7.6v.2" />
  </Svg>
);

/** Larger, to zoom: four corners pointing out. */
export const ExpandIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M14.5 4.5h5v5M9.5 19.5h-5v-5M19.5 4.5l-6 6M4.5 19.5l6-6" />
  </Svg>
);

/** A pushpin: a slide pinned first or last in a slideshow (components/shows/ShowEditor.tsx). */
export const PinIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M9 4h6M10 4v5.5L7 13h10l-3-3.5V4M12 13v7" />
  </Svg>
);

/** A globe: the language of the site (components/LangSwitch.tsx). */
export const GlobeIcon = (p: Props) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.1 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.1-3.6-8.5S9.6 5.8 12 3.5Z" />
  </Svg>
);

/** The sun and the moon: light and dark (components/ThemeSwitch.tsx). */
export const SunIcon = (p: Props) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
  </Svg>
);

export const MoonIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
  </Svg>
);

/** A bell: what's new on the site, for admins (app/activity). */
export const BellIcon = (p: Props) => (
  <Svg {...p}>
    <path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15l1.5-2Z" />
    <path d="M10 20.5a2 2 0 0 0 4 0" />
  </Svg>
);

/** A small chevron pointing down: a menu that opens below. */
export const ChevronDownIcon = (p: Props) => (
  <Svg {...p}>
    <path d="m7 10 5 5 5-5" />
  </Svg>
);
