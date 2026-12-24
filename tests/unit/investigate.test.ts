import { beforeEach, describe, expect, it } from "vitest";
import { resetFakeFirebase } from "@/lib/firebase/fake";
import { clearCache } from "@/lib/server/cache";
import { blockIp } from "@/lib/server/blocklist";
import { recordSecurityEvent } from "@/lib/server/events";
import {
  alertsForEvents,
  investigateIp,
  normalizeIp,
  reverseLookup,
  summarizeEvents,
} from "@/lib/server/investigate";
import type { AlertItem, SecurityEvent } from "@/lib/types";

beforeEach(() => {
  resetFakeFirebase();
  clearCache();
});

function ev(partial: Partial<SecurityEvent>): SecurityEvent {
  return {
    id: partial.id ?? Math.random().toString(36).slice(2),
    type: "honeypot.trigger",
    severity: "medium",
    ip: "198.51.100.5",
    userAgent: "curl/8",
    route: "/.env",
    message: "x",
    metadata: {},
    createdAt: 1_000,
    ownerUid: null,
    ...partial,
  };
}

describe("normalizeIp", () => {
  it("accepts v4 and v6, strips brackets, rejects junk", () => {
    expect(normalizeIp(" 203.0.113.5 ")).toBe("203.0.113.5");
    expect(normalizeIp("[2001:db8::1]")).toBe("2001:db8::1");
    expect(normalizeIp("hello")).toBeNull();
    expect(normalizeIp("999.1.1.1")).toBeNull();
    expect(normalizeIp("")).toBeNull();
    expect(normalizeIp(42)).toBeNull();
    expect(normalizeIp("1".repeat(100))).toBeNull();
  });
});

describe("summarizeEvents", () => {
  it("rolls up timing, severity, routes, types and agents", () => {
    const summary = summarizeEvents([
      ev({ createdAt: 5_000, severity: "high", route: "/.env", type: "honeypot.trigger" }),
      ev({ createdAt: 1_000, severity: "low", route: "/.env", type: "honeypot.trigger", userAgent: "nikto" }),
      ev({ createdAt: 3_000, severity: "critical", route: "/wp-login.php", type: "honeypot.credentials", userAgent: "curl/8" }),
    ]);
    expect(summary.eventCount).toBe(3);
    expect(summary.firstSeenAt).toBe(1_000);
    expect(summary.lastSeenAt).toBe(5_000);
    expect(summary.maxSeverity).toBe("critical");
    expect(summary.topRoutes[0]).toEqual({ route: "/.env", count: 2 });
    expect(summary.typeCounts[0]).toEqual({ type: "honeypot.trigger", count: 2 });
    expect(summary.userAgents).toEqual(["curl/8", "nikto"]);
  });

  it("is empty for no events", () => {
    const summary = summarizeEvents([]);
    expect(summary.eventCount).toBe(0);
    expect(summary.maxSeverity).toBeNull();
    expect(summary.firstSeenAt).toBeNull();
  });
});

describe("alertsForEvents", () => {
  it("keeps only alerts raised by the given events", () => {
    const events = [ev({ id: "e1" }), ev({ id: "e2" })];
    const alerts: AlertItem[] = [
      { id: "a1", title: "x", severity: "high", source: "s", createdAt: 1, acknowledged: false, eventId: "e1" },
      { id: "a2", title: "y", severity: "high", source: "s", createdAt: 1, acknowledged: false, eventId: "zzz" },
      { id: "a3", title: "z", severity: "high", source: "s", createdAt: 1, acknowledged: false, eventId: null },
    ];
    expect(alertsForEvents(alerts, events).map((a) => a.id)).toEqual(["a1"]);
  });
});

describe("reverseLookup", () => {
  it("returns an empty list for junk and never throws", async () => {
    expect(await reverseLookup("not an ip")).toEqual([]);
    expect(Array.isArray(await reverseLookup("192.0.2.1", 50))).toBe(true);
  });
});

describe("investigateIp", () => {
  it("builds a dossier from stored events, alerts and blocks", async () => {
    await recordSecurityEvent({ type: "honeypot.trigger", severity: "medium", message: "probe", ip: "198.51.100.5", route: "/.env" });
    await recordSecurityEvent({ type: "honeypot.credentials", severity: "high", message: "creds", ip: "198.51.100.5", route: "/wp-login.php" });
    await recordSecurityEvent({ type: "honeypot.trigger", severity: "medium", message: "other", ip: "198.51.100.6", route: "/.git" });
    await blockIp({ ip: "198.51.100.5", reason: "test", source: "manual" });
    clearCache();
    const d = await investigateIp("198.51.100.5");
    expect(d.eventCount).toBe(2);
    expect(d.maxSeverity).toBe("high");
    expect(d.alerts).toHaveLength(1);
    expect(d.blocked?.reason).toBe("test");
    expect(d.topRoutes.map((r) => r.route).sort()).toEqual(["/.env", "/wp-login.php"]);
    expect(d.geo?.country).toBe("Local");
  });
});
