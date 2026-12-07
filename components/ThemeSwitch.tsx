"use client";

import { useEffect, useState } from "react";
import { MoonIcon, SunIcon } from "./Icons";
// Kept on the device; the page is drawn in it from the start (app/layout.tsx), so nothing flashes.
import { THEME_COOKIE, type Theme } from "@/lib/theme";

const BAR = { light: "#f7f7f5", dark: "#0b0b0c" };

/** Turns the site light or dark at once, and keeps the choice on this device for a year. */
function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`;
  // The phone's own bar above the page, in the page's colour.
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) meta.content = BAR[theme];
  // The top bar's button and My settings' choice both follow, whichever was tapped.
  window.dispatchEvent(new CustomEvent<Theme>(CHANGED, { detail: theme }));
}

const CHANGED = "memory:theme";

/** The theme now, following a change made anywhere on the page. */
function useTheme(initial: Theme): Theme {
  const [theme, setTheme] = useState<Theme>(initial);
  useEffect(() => {
    const changed = (event: Event) => setTheme((event as CustomEvent<Theme>).detail);
    window.addEventListener(CHANGED, changed);
    return () => window.removeEventListener(CHANGED, changed);
  }, []);
  return theme;
}

/** In the top bar: a moon to turn dark, a sun to turn light again. Light unless chosen. */
export function ThemeSwitch({ initial, labels }: { initial: Theme; labels: { toDark: string; toLight: string } }) {
  const theme = useTheme(initial);
  const label = theme === "dark" ? labels.toLight : labels.toDark;
  return (
    <button
      type="button"
      onClick={() => apply(theme === "dark" ? "light" : "dark")}
      aria-label={label}
      title={label}
      aria-pressed={theme === "dark"}
      className="grid h-9 w-9 place-items-center rounded-full text-soft ring-1 ring-line hover:text-ink"
    >
      {theme === "dark" ? <SunIcon size={17} /> : <MoonIcon size={17} />}
    </button>
  );
}

/** On My settings: the two, side by side, the chosen one marked. */
export function ThemeChoice({ initial, labels }: { initial: Theme; labels: { title: string; help: string; light: string; dark: string } }) {
  const theme = useTheme(initial);
  return (
    <section className="mt-10">
      <h2 className="text-lg font-semibold">{labels.title}</h2>
      <p className="mt-1 text-sm text-soft">{labels.help}</p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {(["light", "dark"] as const).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === theme}
            onClick={() => apply(option)}
            className={`flex items-center justify-center gap-2 rounded-2xl px-3 py-4 font-medium ring-1 transition-colors ${
              option === theme ? "bg-ink text-paper ring-ink" : "bg-card ring-line hover:ring-ink/40"
            }`}
          >
            {option === "light" ? <SunIcon size={18} /> : <MoonIcon size={18} />}
            {labels[option]}
          </button>
        ))}
      </div>
    </section>
  );
}

/** The same, as a line in the person's menu (components/UserMenu.tsx). */
export function ThemeMenuItem({ initial, labels, className }: { initial: Theme; labels: { toDark: string; toLight: string }; className: string }) {
  const theme = useTheme(initial);
  return (
    <button type="button" onClick={() => apply(theme === "dark" ? "light" : "dark")} aria-pressed={theme === "dark"} className={`${className} w-full text-start`}>
      {theme === "dark" ? <SunIcon size={19} className="shrink-0 text-soft" /> : <MoonIcon size={19} className="shrink-0 text-soft" />}
      {theme === "dark" ? labels.toLight : labels.toDark}
    </button>
  );
}
