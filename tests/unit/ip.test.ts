import { describe, expect, it } from "vitest";
import { ipFromHeaders, isIp, isLoopback } from "@/lib/ip";

describe("ip rules", () => {
  it("classifies addresses without node:net", () => {
    expect(isIp("203.0.113.5")).toBe(4);
    expect(isIp("2001:db8::1")).toBe(6);
    expect(isIp("::ffff:203.0.113.5")).toBe(6);
    expect(isIp("999.1.1.1")).toBe(0);
    expect(isIp("hello")).toBe(0);
  });
  it("trusts vercel headers only on vercel", () => {
    const h = new Headers({ "x-real-ip": "198.51.100.9", "x-forwarded-for": "203.0.113.5" });
    expect(ipFromHeaders(h, { vercel: true, trustForwarded: true })).toBe("198.51.100.9");
    expect(ipFromHeaders(h, { vercel: false, trustForwarded: true })).toBe("203.0.113.5");
    expect(ipFromHeaders(new Headers({ "x-forwarded-for": "203.0.113.5" }), { vercel: false, trustForwarded: false })).toBeNull();
  });
  it("trusts no client supplied header off Vercel when forwarding is not trusted", () => {
    const off = { vercel: false, trustForwarded: false };
    expect(ipFromHeaders(new Headers({ "x-real-ip": "198.51.100.9" }), off)).toBeNull();
    expect(ipFromHeaders(new Headers({ "x-real-ip": "198.51.100.9", "x-forwarded-for": "203.0.113.5" }), off)).toBeNull();
    expect(ipFromHeaders(new Headers({ "x-real-ip": "198.51.100.9" }), { vercel: false, trustForwarded: true })).toBe("198.51.100.9");
    expect(ipFromHeaders(new Headers({ "x-real-ip": "198.51.100.9" }), { vercel: true, trustForwarded: false })).toBe("198.51.100.9");
  });
  it("knows loopback in every spelling", () => {
    for (const ip of ["127.0.0.1", "127.9.9.9", "::1", "::ffff:127.0.0.1", "::"]) expect(isLoopback(ip)).toBe(true);
    expect(isLoopback("203.0.113.5")).toBe(false);
  });
});
