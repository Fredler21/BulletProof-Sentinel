/** Shared between server and client: the cookie that remembers Night shift. */
export const THEME_COOKIE = "sentinel-theme";
export type Theme = "light" | "dark";

export function parseTheme(value: string | undefined | null): Theme {
  return value === "dark" ? "dark" : "light";
}
