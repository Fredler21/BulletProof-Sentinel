import { promises as dns } from "node:dns";
import { isIP } from "node:net";
import { getBlockedIp } from "@/lib/server/blocklist";
import { listEventsForIp, listRecentAlerts } from "@/lib/server/events";
import { getFlagsForIp, noteCloudAfterResponse } from "@/lib/server/flags";
import { getGeoForIp } from "@/lib/server/geoip";
import type {
  AlertItem,
  IpDossier,
  RouteCount,
  SecurityEvent,
  SecurityEventType,
  ThreatSeverity,
  TypeCount,
} from "@/lib/types";

const SEV_RANK: Record<ThreatSeverity, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

/** Trims, strips IPv6 brackets and returns the address or null. */
export function normalizeIp(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().replace(/^\[|\]$/g, "");
  if (!s || s.length > 64) return null;
  return isIP(s) ? s : null;
}

/** Reverse DNS with a hard timeout. Best effort: errors become an empty list. */
export async function reverseLookup(ip: string, timeoutMs = 2000): Promise<string[]> {
  if (!isIP(ip)) return [];
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<string[]>((resolve) => {
    timer = setTimeout(() => resolve([]), timeoutMs);
  });
  try {
    const names = await Promise.race([dns.reverse(ip), timeout]);
    return names.slice(0, 5);
  } catch {
    return [];
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface EventSummary {
  eventCount: number;
  firstSeenAt: number | null;
  lastSeenAt: number | null;
  maxSeverity: ThreatSeverity | null;
  topRoutes: RouteCount[];
  typeCounts: TypeCount[];
  userAgents: string[];
}

/** Pure rollup of an event list; the page and the API share it. */
export function summarizeEvents(events: ReadonlyArray<SecurityEvent>): EventSummary {
  let first: number | null = null;
  let last: number | null = null;
  let max: ThreatSeverity | null = null;
  const routes = new Map<string, number>();
  const types = new Map<SecurityEventType, number>();
  const agents: string[] = [];
  for (const e of events) {
    if (first === null || e.createdAt < first) first = e.createdAt;
    if (last === null || e.createdAt > last) last = e.createdAt;
    if (max === null || SEV_RANK[e.severity] > SEV_RANK[max]) max = e.severity;
    if (e.route) routes.set(e.route, (routes.get(e.route) ?? 0) + 1);
    types.set(e.type, (types.get(e.type) ?? 0) + 1);
    const ua = e.userAgent?.trim();
    if (ua && !agents.includes(ua) && agents.length < 8) agents.push(ua);
  }
  const topRoutes = [...routes.entries()]
    .map(([route, count]) => ({ route, count }))
    .sort((a, b) => b.count - a.count || a.route.localeCompare(b.route))
    .slice(0, 10);
  const typeCounts = [...types.entries()]
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count);
  return {
    eventCount: events.length,
    firstSeenAt: first,
    lastSeenAt: last,
    maxSeverity: max,
    topRoutes,
    typeCounts,
    userAgents: agents,
  };
}

/** Alerts raised by any of the given events. */
export function alertsForEvents(
  alerts: ReadonlyArray<AlertItem>,
  events: ReadonlyArray<SecurityEvent>,
): AlertItem[] {
  const ids = new Set(events.map((e) => e.id));
  return alerts.filter((a) => a.eventId && ids.has(a.eventId));
}

/**
 * Everything the console knows about one address. Each lookup is isolated so
 * a slow geo provider or a DNS failure never blanks the rest of the page.
 */
export async function investigateIp(ip: string): Promise<IpDossier> {
  const [eventsR, alertsR, blockedR, geoR, rdnsR, flagsR] = await Promise.allSettled([
    listEventsForIp(ip, 200),
    listRecentAlerts(200),
    getBlockedIp(ip),
    getGeoForIp(ip),
    reverseLookup(ip),
    getFlagsForIp(ip),
  ]);
  const events = eventsR.status === "fulfilled" ? eventsR.value : [];
  const alerts = alertsR.status === "fulfilled" ? alertsForEvents(alertsR.value, events) : [];
  const summary = summarizeEvents(events);
  const geo = geoR.status === "fulfilled" ? geoR.value : null;
  if (geo) noteCloudAfterResponse(new Map([[ip, geo]]));
  return {
    ip,
    ...summary,
    events: events.slice(0, 50),
    alerts,
    blocked: blockedR.status === "fulfilled" ? blockedR.value : null,
    geo,
    reverseDns: rdnsR.status === "fulfilled" ? rdnsR.value : [],
    flags: flagsR.status === "fulfilled" ? flagsR.value : [],
  };
}
