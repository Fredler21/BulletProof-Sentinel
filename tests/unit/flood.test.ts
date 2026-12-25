import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, type NextFetchEvent } from "next/server";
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
  it("counts forwarded addresses only, never loopback, and caps a long path at 200 characters", async () => {
    process.env.FLOOD_PER_IP_PER_MIN = "2";
    process.env.INTERNAL_SECRET = "t";
    process.env.TRUST_FORWARDED_FOR = "true";
    delete process.env.VERCEL;
    const fetchMock = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>(() => Promise.reject(new Error("offline")));
    vi.stubGlobal("fetch", fetchMock);
    vi.resetModules();
    const { middleware } = await import("@/middleware");
    const waitUntil = vi.fn();
    const event = { waitUntil } as unknown as NextFetchEvent;
    const hit = (path: string, ip: string) => middleware(new NextRequest("http://localhost" + path, { headers: { "x-forwarded-for": ip } }), event);

    for (let i = 0; i < 3; i += 1) hit("/wp-login.php", "127.0.0.1");
    expect(waitUntil).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();

    for (let i = 0; i < 3; i += 1) hit("/wp-login.php", "203.0.113.9");
    expect(waitUntil).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url).endsWith("/api/internal/flood")).toBe(true);
    expect((init.headers as Record<string, string>)["x-internal-secret"]).toBe("t");
    expect(JSON.parse(String(init.body))).toEqual({ ip: "203.0.113.9", count: 3, topPaths: ["/wp-login.php"] });

    const longPath = "/" + "a".repeat(299);
    for (let i = 0; i < 3; i += 1) hit(longPath, "203.0.113.10");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const longReport = JSON.parse(String(fetchMock.mock.calls[1][1].body));
    expect(longReport.ip).toBe("203.0.113.10");
    expect(longReport.topPaths[0]).toHaveLength(200);
  });
});
