import { describe, expect, it } from "vitest";
import {
  buildLiveStats,
  mapSources,
  perHourBuckets,
  perMinuteBuckets,
  stormCondition,
  threatLevel,
  topCountries,
  topSources,
} from "@/lib/server/liveStats";
import type { GeoInfo, SecurityEvent } from "@/lib/types";

const NOW = 1_800_000_000_000;
const MIN = 60_000;

function ev(partial: Partial<SecurityEvent> & { createdAt: number }): SecurityEvent {
  return {
    id: `e-${partial.createdAt}-${Math.random().toString(36).slice(2, 6)}`,
    type: "honeypot.trigger",
    severity: "medium",
    ip: "198.51.100.1",
    userAgent: null,
    route: "/.env",
    message: "Honeypot triggered: /.env",
    metadata: {},
    ownerUid: null,
    ...partial,
  };
}

function geo(ip: string, countryCode: string, country: string): [string, GeoInfo] {
  return [
    ip,
    { ip, country, countryCode, region: null, city: null, org: null, asn: null, lat: null, lon: null, cachedAt: NOW },
  ];
}

function geo2(ip: string, lat: number, lon: number): [string, GeoInfo] {
  return [
    ip,
    { ip, country: "United States", countryCode: "US", region: null, city: "New York", org: "Example", asn: null, lat, lon, cachedAt: NOW },
  ];
}

describe("perMinuteBuckets", () => {
  it("puts the current minute last and the oldest first", () => {
    const events = [ev({ createdAt: NOW - 10_000 }), ev({ createdAt: NOW - 59 * MIN - 30_000 }), ev({ createdAt: NOW - 30 * MIN })];
    const b = perMinuteBuckets(events, NOW);
    expect(b).toHaveLength(60);
    expect(b[59]).toBe(1);
    expect(b[0]).toBe(1);
    expect(b[29]).toBe(1);
    expect(b.reduce((a, c) => a + c, 0)).toBe(3);
  });

  it("ignores events outside the hour or in the future", () => {
    const b = perMinuteBuckets([ev({ createdAt: NOW - 61 * MIN }), ev({ createdAt: NOW + 5_000 })], NOW);
    expect(b.reduce((a, c) => a + c, 0)).toBe(0);
  });
});

describe("threatLevel", () => {
  it("is calm when nothing high or critical happened", () => {
    const t = threatLevel([ev({ createdAt: NOW - MIN }), ev({ createdAt: NOW - 2 * MIN, ip: "198.51.100.2" })], NOW);
    expect(t.level).toBe("calm");
    expect(t.reason).toContain("2 events");
    expect(t.reason).toContain("2 sources");
  });

  it("is elevated on a high event or five sources", () => {
    expect(threatLevel([ev({ createdAt: NOW - MIN, severity: "high" })], NOW).level).toBe("elevated");
    const five = [1, 2, 3, 4, 5].map((n) => ev({ createdAt: NOW - n * MIN, ip: `203.0.113.${n}` }));
    const t = threatLevel(five, NOW);
    expect(t.level).toBe("elevated");
    expect(t.reason).toContain("5 distinct sources");
  });

  it("is critical on a critical event in the last 15 minutes or three credential attempts", () => {
    expect(threatLevel([ev({ createdAt: NOW - 14 * MIN, severity: "critical" })], NOW).level).toBe("critical");
    // A critical event older than 15 minutes no longer counts on its own.
    expect(threatLevel([ev({ createdAt: NOW - 16 * MIN, severity: "critical" })], NOW).level).toBe("calm");
    const creds = [1, 2, 3].map((n) => ev({ createdAt: NOW - n * MIN, type: "honeypot.credentials", severity: "high" }));
    const t = threatLevel(creds, NOW);
    expect(t.level).toBe("critical");
    expect(t.reason).toContain("3 credential attempts");
  });
});

describe("topSources and topCountries", () => {
  const g = new Map<string, GeoInfo>([geo("198.51.100.1", "DE", "Germany"), geo("203.0.113.9", "BR", "Brazil")]);
  const events = [
    ev({ createdAt: NOW - MIN, ip: "198.51.100.1", severity: "low" }),
    ev({ createdAt: NOW - 2 * MIN, ip: "198.51.100.1", severity: "high" }),
    ev({ createdAt: NOW - 3 * MIN, ip: "203.0.113.9", severity: "critical" }),
    ev({ createdAt: NOW - 4 * MIN, ip: null }),
  ];

  it("ranks sources by count and keeps the worst severity", () => {
    const s = topSources(events, g, new Map());
    expect(s[0]).toMatchObject({ ip: "198.51.100.1", count: 2, worst: "high", countryCode: "DE" });
    expect(s[1]).toMatchObject({ ip: "203.0.113.9", count: 1, worst: "critical" });
    expect(s).toHaveLength(2);
  });

  it("counts countries from the geo map only", () => {
    const c = topCountries(events, g);
    expect(c[0]).toMatchObject({ countryCode: "DE", country: "Germany", count: 2 });
    expect(c[1]).toMatchObject({ countryCode: "BR", count: 1 });
  });
});

describe("buildLiveStats", () => {
  it("counts the windows from the documents it was given", () => {
    const hour = [ev({ createdAt: NOW - MIN }), ev({ createdAt: NOW - 5 * MIN, type: "honeypot.credentials", severity: "high" })];
    const day = [...hour, ev({ createdAt: NOW - 5 * 60 * MIN, type: "tripwire.triggered", severity: "high", ip: "203.0.113.9" })];
    const stats = buildLiveStats({
      now: NOW,
      hourEvents: hour,
      dayEvents: day,
      capped24h: false,
      alerts: [
        { id: "a1", title: "x", severity: "high", source: "s", createdAt: NOW, acknowledged: false, eventId: null, status: "open" },
        { id: "a2", title: "y", severity: "high", source: "s", createdAt: NOW, acknowledged: true, eventId: null, status: "resolved" },
      ],
      blocked: [],
      traps: [{ id: "t1", name: "Fake Admin Portal", path: "/honeypot/admin", kind: "fake-admin", description: "", createdAt: NOW, hits: 4, lastHitAt: NOW - MIN }],
      geo: new Map(),
      flags: new Map(),
      lastMinuteCount: 0,
      hourCount: 0,
      floodFlags: [],
      bruteForceFlags24h: 0,
    });
    expect(stats.eventsLastHour).toBe(2);
    expect(stats.eventsLast24h).toBe(3);
    expect(stats.credentialAttempts24h).toBe(1);
    expect(stats.tripwires24h).toBe(1);
    expect(stats.highOrCritical1h).toBe(1);
    expect(stats.openAlerts).toBe(1);
    expect(stats.decoysArmed).toBe(1);
    expect(stats.honeypotHits).toBe(4);
    expect(stats.topDecoys[0]).toMatchObject({ name: "Fake Admin Portal", hits: 4 });
    expect(stats.perMinute.reduce((a, c) => a + c, 0)).toBe(2);
    expect(stats.threat.level).toBe("elevated");
    expect(stats.lastEventAt).toBe(NOW - MIN);
  });
});

describe("perHourBuckets", () => {
  it("has 24 buckets with the current hour last", () => {
    const b = perHourBuckets([ev({ createdAt: NOW - 10_000 }), ev({ createdAt: NOW - 23 * 60 * MIN - 5_000 }), ev({ createdAt: NOW - 25 * 60 * MIN })], NOW);
    expect(b).toHaveLength(24);
    expect(b[23]).toBe(1);
    expect(b[0]).toBe(1);
    expect(b.reduce((a, c) => a + c, 0)).toBe(2);
  });
});

describe("mapSources", () => {
  it("returns one bubble per located address, biggest first, capped at the limit", () => {
    const geo = new Map([geo2("198.51.100.1", 40.7, -74), geo2("198.51.100.2", 48.8, 2.3)]);
    const events = [ev({ ip: "198.51.100.1", createdAt: NOW - 1 }), ev({ ip: "198.51.100.1", createdAt: NOW - 2, severity: "critical" }), ev({ ip: "198.51.100.2", createdAt: NOW - 3 }), ev({ ip: "203.0.113.9", createdAt: NOW - 4 })];
    const out = mapSources(events, geo, new Map([["198.51.100.1", ["bruteForce"]]]), 80);
    expect(out.map((s) => s.ip)).toEqual(["198.51.100.1", "198.51.100.2"]);
    expect(out[0]).toMatchObject({ count: 2, worst: "critical", lat: 40.7, lon: -74, flags: ["bruteForce"] });
    expect(mapSources(events, geo, new Map(), 1)).toHaveLength(1);
  });
  it("falls back to the country centroid when the lookup has no coordinates", () => {
    const g: GeoInfo = { ip: "198.51.100.3", country: "Germany", countryCode: "DE", region: null, city: null, org: null, asn: null, lat: null, lon: null, cachedAt: NOW };
    const out = mapSources([ev({ ip: "198.51.100.3", createdAt: NOW - 1 })], new Map([["198.51.100.3", g]]), new Map(), 80);
    expect(out[0]).toMatchObject({ lat: 51, lon: 10 });
  });
});

describe("stormCondition", () => {
  it("is true while a flood flag is under ten minutes old", () => {
    expect(stormCondition({ lastMinute: 0, lastHour: 0, newestFloodFlagAt: NOW - 9 * MIN, now: NOW })).toBe(true);
    expect(stormCondition({ lastMinute: 0, lastHour: 0, newestFloodFlagAt: NOW - 11 * MIN, now: NOW })).toBe(false);
  });
  it("is true when the current minute is five times the hourly average with at least 30 events", () => {
    expect(stormCondition({ lastMinute: 30, lastHour: 300, newestFloodFlagAt: null, now: NOW })).toBe(true);
    expect(stormCondition({ lastMinute: 29, lastHour: 60, newestFloodFlagAt: null, now: NOW })).toBe(false);
    expect(stormCondition({ lastMinute: 50, lastHour: 3000, newestFloodFlagAt: null, now: NOW })).toBe(false);
  });
});
