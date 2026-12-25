import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/internal/flood/route";
import { resetFakeFirebase } from "@/lib/firebase/fake";
import { clearCache } from "@/lib/server/cache";
import { listRecentAlerts, listRecentEvents } from "@/lib/server/events";
import { isFloodExempt } from "@/middleware";

const savedEnv = { ...process.env };

beforeEach(() => {
  resetFakeFirebase();
  clearCache();
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
  // The route writes the flood event, then the detection.flagged row for the
  // new FLOOD flag a few milliseconds later. A frozen clock gives both rows one
  // timestamp, so the newest first list keeps them in write order and
  // events[0] below is the flood event itself.
  vi.useFakeTimers({ toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  process.env = { ...savedEnv };
});

describe("flood detection", () => {
  it("exempts static assets, the polling routes and itself", () => {
    for (const p of ["/_next/static/chunk.js", "/_next/image", "/favicon.ico", "/robots.txt", "/api/internal/flood", "/api/live/feed", "/api/live/stats"]) expect(isFloodExempt(p)).toBe(true);
    for (const p of ["/", "/admin", "/.env", "/api/events", "/dashboard/live", "/api/auth/session"]) expect(isFloodExempt(p)).toBe(false);
  });
  it("the internal route refuses a bad secret and a bad body, and records a flood", async () => {
    process.env.INTERNAL_SECRET = "s3cret";
    const call = (headers: Record<string, string>, body: unknown) => POST(new NextRequest("http://localhost/api/internal/flood", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }));
    expect((await call({ "x-internal-secret": "wrong" }, {})).status).toBe(401);
    expect((await call({ "x-internal-secret": "s3cret" }, { ip: "nope", count: 5, topPaths: [] })).status).toBe(400);
    expect((await call({ "x-internal-secret": "s3cret" }, { ip: "203.0.113.5", count: 340, topPaths: ["/admin", "/.env"] })).status).toBe(200);
    const events = await listRecentEvents(10);
    expect(events[0]).toMatchObject({ type: "flood.detected", ip: "203.0.113.5", route: "/admin" });
    const alerts = (await listRecentAlerts(10)).filter((a) => a.source === "detection");
    expect(alerts).toHaveLength(1);
    expect(alerts[0].title).toBe("HTTP flood on /admin: 340 req/min from 203.0.113.5");
    expect((await listRecentAlerts(10)).filter((a) => a.source === "flood.detected")).toHaveLength(0);
  });
});
