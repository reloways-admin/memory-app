/** Light or dark, kept on the device in a cookie (components/ThemeSwitch.tsx). Light unless chosen. */
export type Theme = "light" | "dark";
export const THEME_COOKIE = "memory_theme";

export function themeOf(value: string | undefined | null): Theme {
  return value === "dark" ? "dark" : "light";
}
