import { describe, expect, it } from "vitest";
import { ipFromHeaders } from "@/lib/server/request";

describe("ipFromHeaders", () => {
  it("uses the last valid address in X-Forwarded-For (the proxy-appended one)", () => {
    const h = new Headers({ "x-forwarded-for": "10.0.0.1, 203.0.113.5" });
    expect(ipFromHeaders(h)).toBe("203.0.113.5");
  });

  it("ignores a spoofed non-IP value and falls back", () => {
    const h = new Headers({ "x-forwarded-for": "not an ip", "x-real-ip": "198.51.100.9" });
    expect(ipFromHeaders(h)).toBe("198.51.100.9");
  });

  it("returns null when nothing usable is present", () => {
    expect(ipFromHeaders(new Headers())).toBeNull();
    expect(ipFromHeaders(new Headers({ "x-forwarded-for": "hello world" }))).toBeNull();
  });

  it("accepts IPv6", () => {
    const h = new Headers({ "x-forwarded-for": "2001:db8::1" });
    expect(ipFromHeaders(h)).toBe("2001:db8::1");
  });
});
