import { describe, expect, it } from "vitest";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";

describe("parseTheme", () => {
  it("defaults to day shift (light)", () => {
    expect(parseTheme(undefined)).toBe("light");
    expect(parseTheme(null)).toBe("light");
    expect(parseTheme("")).toBe("light");
    expect(parseTheme("purple")).toBe("light");
  });

  it("only turns on night shift for the exact value", () => {
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("DARK")).toBe("light");
  });

  it("uses a stable cookie name", () => {
    expect(THEME_COOKIE).toBe("sentinel-theme");
  });
});
