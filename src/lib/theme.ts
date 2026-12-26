/** Shared between server and client: the cookie that remembers the shift. Night is the default, Day is remembered. */
export const THEME_COOKIE = "sentinel-theme";
export type Theme = "light" | "dark";

export function parseTheme(value: string | undefined | null): Theme {
  return value === "light" ? "light" : "dark";
}
