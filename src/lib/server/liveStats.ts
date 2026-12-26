import type {
  LiveCountry,
  LiveDecoy,
  LiveSource,
  LiveStatsPayload,
  LiveThreat,
  MapSource,
} from "@/lib/liveTypes";
import type {
  AlertItem,
  AttackerFlag,
  BlockedIp,
  GeoInfo,
  HoneypotTrap,
  SecurityEvent,
  ThreatSeverity,
} from "@/lib/types";

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

/** The 24 hour read stops here; the console says "2,000+" when it does. */
export const DAY_READ_LIMIT = 2000;
export const HOUR_READ_LIMIT = 1000;

const SEV_RANK: Record<ThreatSeverity, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

type EventLike = Pick<SecurityEvent, "createdAt"> &
  Partial<Pick<SecurityEvent, "severity" | "type" | "ip">>;

function plural(n: number, word: string): string {
  return `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
}

/**
 * Sixty one minute buckets covering the last hour. Index 59 is the minute
 * that contains `now`, index 0 the minute that started 60 minutes ago.
 * Events outside the window are ignored.
 */
export function perMinuteBuckets(events: EventLike[], now: number): number[] {
  const buckets = new Array<number>(60).fill(0);
  for (const e of events) {
    const age = now - e.createdAt;
    if (age < 0 || age >= HOUR_MS) continue;
    const idx = 59 - Math.floor(age / MINUTE_MS);
    buckets[idx] += 1;
  }
  return buckets;
}

/**
 * The threat level is derived from what actually happened in the last hour,
 * and the reason states the numbers so an operator can check it.
 */
export function threatLevel(hourEvents: EventLike[], now: number): LiveThreat {
  const inHour = hourEvents.filter(
    (e) => e.createdAt <= now && now - e.createdAt < HOUR_MS,
  );
  const critical15 = inHour.filter(
    (e) => e.severity === "critical" && now - e.createdAt < 15 * MINUTE_MS,
  ).length;
  const creds = inHour.filter((e) => e.type === "honeypot.credentials").length;
  const high = inHour.filter((e) => e.severity === "high").length;
  const sources = new Set(inHour.map((e) => e.ip).filter(Boolean)).size;

  if (critical15 > 0 || creds >= 3) {
    return {
      level: "critical",
      reason: `${plural(critical15, "critical event")} in the last 15 minutes and ${plural(creds, "credential attempt")} in the last hour.`,
    };
  }
  if (high > 0 || sources >= 5) {
    return {
      level: "elevated",
      reason: `${plural(high, "high severity event")} and ${plural(sources, "distinct source")} in the last hour.`,
    };
  }
  return {
    level: "calm",
    reason: `No high or critical events in the last hour. ${plural(inHour.length, "event")} from ${plural(sources, "source")}.`,
  };
}

export function topSources(
  events: EventLike[],
  geo: Map<string, GeoInfo>,
  flags: Map<string, AttackerFlag[]>,
  limit = 6,
): LiveSource[] {
  const map = new Map<string, LiveSource>();
  for (const e of events) {
    if (!e.ip) continue;
    const sev = e.severity ?? "low";
    const cur = map.get(e.ip);
    if (!cur) {
      map.set(e.ip, {
        ip: e.ip,
        count: 1,
        worst: sev,
        countryCode: geo.get(e.ip)?.countryCode ?? null,
        lastSeen: e.createdAt,
        org: geo.get(e.ip)?.org ?? null,
        flags: flags.get(e.ip) ?? [],
      });
    } else {
      cur.count += 1;
      cur.lastSeen = Math.max(cur.lastSeen, e.createdAt);
      if (SEV_RANK[sev] > SEV_RANK[cur.worst]) cur.worst = sev;
    }
  }
  return [...map.values()]
    .sort((a, b) => b.count - a.count || b.lastSeen - a.lastSeen)
    .slice(0, limit);
}

// Country centroid fallback for the rare address whose geo lookup carried no
// coordinates. The real lat/lon from the geo provider is preferred.
const COUNTRY_CENTROIDS: Record<string, [number, number]> = {
  US: [38, -97], CA: [56, -106], MX: [23, -102], BR: [-10, -55], AR: [-34, -64],
  GB: [54, -2], IE: [53, -8], FR: [46, 2], DE: [51, 10], ES: [40, -4], IT: [42, 12],
  NL: [52, 5], SE: [60, 18], NO: [62, 10], FI: [64, 26], PL: [52, 19], UA: [49, 32],
  RU: [60, 100], TR: [39, 35], EG: [27, 30], ZA: [-30, 25], NG: [10, 8], KE: [-1, 38],
  IN: [22, 78], CN: [35, 105], JP: [36, 138], KR: [37, 127], SG: [1, 103], MY: [4, 102],
  ID: [-2, 118], TH: [15, 100], VN: [16, 108], PH: [13, 122], AU: [-25, 134], NZ: [-41, 174],
  SA: [24, 45], AE: [24, 54], IL: [31, 35], IR: [32, 53], PK: [30, 70],
};

export function coordsFor(geo: GeoInfo | undefined): { lat: number; lon: number } | null {
  if (!geo) return null;
  if (typeof geo.lat === "number" && typeof geo.lon === "number") {
    return { lat: geo.lat, lon: geo.lon };
  }
  const code = geo.countryCode?.toUpperCase();
  if (code && COUNTRY_CENTROIDS[code]) {
    const [lat, lon] = COUNTRY_CENTROIDS[code];
    return { lat, lon };
  }
  return null;
}

/** Twenty four hourly buckets. Index 23 is the hour that contains `now`. */
export function perHourBuckets(events: EventLike[], now: number): number[] {
  const buckets = new Array<number>(24).fill(0);
  for (const e of events) {
    const age = now - e.createdAt;
    if (age < 0 || age >= DAY_MS) continue;
    buckets[23 - Math.floor(age / HOUR_MS)] += 1;
  }
  return buckets;
}

/** One bubble per located address, biggest first. */
export function mapSources(
  events: EventLike[],
  geo: Map<string, GeoInfo>,
  flags: Map<string, AttackerFlag[]>,
  limit = 80,
): MapSource[] {
  const map = new Map<string, MapSource>();
  for (const e of events) {
    if (!e.ip) continue;
    const g = geo.get(e.ip);
    const c = coordsFor(g);
    if (!g || !c) continue;
    const sev = e.severity ?? "low";
    const cur = map.get(e.ip);
    if (!cur) {
      map.set(e.ip, {
        ip: e.ip,
        count: 1,
        worst: sev,
        lastSeen: e.createdAt,
        lat: c.lat,
        lon: c.lon,
        city: g.city ?? null,
        country: g.country ?? null,
        countryCode: g.countryCode ?? null,
        org: g.org ?? null,
        flags: flags.get(e.ip) ?? [],
      });
    } else {
      cur.count += 1;
      cur.lastSeen = Math.max(cur.lastSeen, e.createdAt);
      if (SEV_RANK[sev] > SEV_RANK[cur.worst]) cur.worst = sev;
    }
  }
  return [...map.values()]
    .sort((a, b) => b.count - a.count || b.lastSeen - a.lastSeen)
    .slice(0, limit);
}

/** A storm is a fresh flood flag, or a minute far above the hourly average. */
export function stormCondition(input: {
  lastMinute: number;
  lastHour: number;
  newestFloodFlagAt: number | null;
  now: number;
}): boolean {
  const { lastMinute, lastHour, newestFloodFlagAt, now } = input;
  if (newestFloodFlagAt !== null && now - newestFloodFlagAt < 10 * MINUTE_MS) return true;
  return lastMinute >= 30 && lastMinute > 5 * (lastHour / 60);
}

export function topCountries(
  events: EventLike[],
  geo: Map<string, GeoInfo>,
  limit = 5,
): LiveCountry[] {
  const map = new Map<string, LiveCountry>();
  for (const e of events) {
    if (!e.ip) continue;
    const g = geo.get(e.ip);
    const code = g?.countryCode?.toUpperCase();
    if (!code) continue;
    const cur = map.get(code);
    if (!cur) map.set(code, { countryCode: code, country: g?.country ?? null, count: 1 });
    else cur.count += 1;
  }
  return [...map.values()].sort((a, b) => b.count - a.count).slice(0, limit);
}

export function topDecoys(traps: HoneypotTrap[], limit = 5): LiveDecoy[] {
  return [...traps]
    .sort((a, b) => (b.lastHitAt ?? 0) - (a.lastHitAt ?? 0) || (b.hits ?? 0) - (a.hits ?? 0))
    .slice(0, limit)
    .map((t) => ({
      id: t.id,
      name: t.name,
      path: t.path,
      hits: t.hits ?? 0,
      lastHitAt: t.lastHitAt ?? null,
    }));
}

export interface BuildLiveStatsInput {
  now: number;
  /** Events from the last hour, newest first. */
  hourEvents: SecurityEvent[];
  /** Events from the last 24 hours, newest first, possibly capped. */
  dayEvents: SecurityEvent[];
  capped24h: boolean;
  alerts: AlertItem[];
  blocked: BlockedIp[];
  traps: HoneypotTrap[];
  geo: Map<string, GeoInfo>;
  flags: Map<string, AttackerFlag[]>;
  lastMinuteCount: number;
  hourCount: number;
  floodFlags: { ip: string; peakPerMinute: number; path: string | null; lastAt: number }[];
  bruteForceFlags24h: number;
}

export function buildLiveStats(input: BuildLiveStatsInput): LiveStatsPayload {
  const { now, hourEvents, dayEvents, alerts, blocked, traps, geo, flags } = input;
  const hour = hourEvents.filter((e) => now - e.createdAt < HOUR_MS && e.createdAt <= now);
  const day = dayEvents.filter((e) => now - e.createdAt < DAY_MS && e.createdAt <= now);
  const ips = (list: SecurityEvent[]) => new Set(list.map((e) => e.ip).filter(Boolean)).size;
  const newestFloodFlagAt = input.floodFlags.length ? Math.max(...input.floodFlags.map((f) => f.lastAt)) : null;
  const newest = day[0]?.createdAt ?? hour[0]?.createdAt ?? null;
  return {
    eventsLastHour: hour.length,
    eventsLast24h: day.length,
    capped24h: input.capped24h,
    sourcesLastHour: ips(hour),
    sourcesLast24h: ips(day),
    credentialAttempts24h: day.filter((e) => e.type === "honeypot.credentials").length,
    tripwires24h: day.filter((e) => e.type === "tripwire.triggered").length,
    highOrCritical1h: hour.filter((e) => e.severity === "high" || e.severity === "critical").length,
    openAlerts: alerts.filter((a) => (a.status ?? "open") !== "resolved").length,
    blockedIps: blocked.length,
    decoysArmed: traps.length,
    perMinute: perMinuteBuckets(hour, now),
    topSources: topSources(hour, geo, flags),
    topCountries: topCountries(day, geo),
    topDecoys: topDecoys(traps),
    lastEventAt: newest,
    threat: threatLevel(hour, now),
    perHour24: perHourBuckets(day, now),
    topSources24h: topSources(day, geo, flags, 8),
    mapSources: mapSources(day, geo, flags),
    bruteForceFlags24h: input.bruteForceFlags24h,
    honeypotHits: traps.reduce((sum, t) => sum + (t.hits ?? 0), 0),
    floodAlerts24h: day.filter((e) => e.type === "flood.detected").length,
    storm: {
      active: stormCondition({
        lastMinute: input.lastMinuteCount,
        lastHour: input.hourCount,
        newestFloodFlagAt,
        now,
      }),
      perMinute: input.lastMinuteCount,
      hourAverage: Math.round(input.hourCount / 60),
      ips: input.floodFlags.slice(0, 5),
    },
    serverTime: now,
  };
}
