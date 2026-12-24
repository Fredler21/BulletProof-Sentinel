import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { resetFakeFirebase } from "@/lib/firebase/fake";
import { clearCache } from "@/lib/server/cache";
import { resetQuotaGuards } from "@/lib/server/quotaGuard";
import { respondAsDecoy } from "@/lib/server/honeypotResponses";

function req(path: string, ip = "203.0.113.10"): NextRequest {
  return new NextRequest(`http://sentinel.test${path}`, {
    headers: { "x-forwarded-for": ip, "user-agent": "curl/8.0" },
  });
}

beforeEach(() => {
  resetFakeFirebase();
  clearCache();
  resetQuotaGuards();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("respondAsDecoy (playful mode)", () => {
  it("serves a fake .env with a trap marker header", async () => {
    const res = await respondAsDecoy(req("/.env"), "/.env");
    expect(res.status).toBe(200);
    expect(res.headers.get("x-sentinel-trap")).toBe("1");
    const body = await res.text();
    expect(body).toContain("DATABASE_URL=");
    expect(body).toContain("Sentinel");
  });

  it("answers graphql probes with a 400 error envelope", async () => {
    const res = await respondAsDecoy(req("/graphql"), "/graphql");
    expect(res.status).toBe(400);
    const json = (await res.json()) as { errors: unknown[] };
    expect(Array.isArray(json.errors)).toBe(true);
  });
});

describe("respondAsDecoy (stealth mode)", () => {
  it("drops every Sentinel hint and looks like a real leak", async () => {
    vi.stubEnv("HONEYPOT_STEALTH", "true");
    const res = await respondAsDecoy(req("/.env"), "/.env");
    expect(res.status).toBe(200);
    expect(res.headers.get("x-sentinel-trap")).toBeNull();
    expect(res.headers.get("x-sentinel-notice")).toBeNull();
    expect(res.headers.get("server")).toContain("Apache");
    const body = await res.text();
    expect(body).toContain("DATABASE_URL=");
    expect(body.toLowerCase()).not.toContain("sentinel");
    expect(body.toLowerCase()).not.toContain("honeypot");
  });

  it("keeps JSON decoys clean too", async () => {
    vi.stubEnv("HONEYPOT_STEALTH", "true");
    const res = await respondAsDecoy(req("/actuator/env"), "/actuator/env");
    const text = await res.text();
    expect(text.toLowerCase()).not.toContain("sentinel");
    expect(text).toContain("spring.datasource.url");
  });
});
