import { cookies } from "next/headers";
import { parseTheme, THEME_COOKIE, type Theme } from "@/lib/theme";

/**
 * Day shift (light) is the default. Night shift is remembered in a cookie so
 * the server can render the right theme on the first byte: no flash, and no
 * inline script to carve out of the Content Security Policy.
 */
export async function getTheme(): Promise<Theme> {
  const jar = await cookies();
  return parseTheme(jar.get(THEME_COOKIE)?.value);
}
