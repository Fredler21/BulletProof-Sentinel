import { describe, expect, it } from "vitest";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";

describe("parseTheme", () => {
  it("defaults to night shift (dark)", () => {
    expect(parseTheme(undefined)).toBe("dark");
    expect(parseTheme(null)).toBe("dark");
    expect(parseTheme("")).toBe("dark");
    expect(parseTheme("purple")).toBe("dark");
    expect(parseTheme("DARK")).toBe("dark");
  });

  it("keeps an explicit day shift choice", () => {
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("LIGHT")).toBe("dark");
  });

  it("uses a stable cookie name", () => {
    expect(THEME_COOKIE).toBe("sentinel-theme");
  });
});
