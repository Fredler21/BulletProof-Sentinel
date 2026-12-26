import { adminDb } from "@/lib/firebase/admin";
import { cached } from "@/lib/server/cache";
import { listBlockedIps } from "@/lib/server/blocklist";
import { listRecentAlerts } from "@/lib/server/events";
import { countBruteForceFlags, countEventsSince, recentFloodFlags } from "@/lib/server/detections";
import { getFlagsForIps, noteCloudAfterResponse } from "@/lib/server/flags";
import { getGeoForIps } from "@/lib/server/geoip";
import { listTraps } from "@/lib/server/honeypots";
import {
  buildLiveStats,
  DAY_MS,
  DAY_READ_LIMIT,
  HOUR_MS,
  HOUR_READ_LIMIT,
  MINUTE_MS,
  threatLevel,
} from "@/lib/server/liveStats";
import type { LiveStatsPayload, LiveThreat } from "@/lib/liveTypes";
import type { SecurityEvent } from "@/lib/types";

export async function eventsSince(since: number, limit: number): Promise<SecurityEvent[]> {
  const snap = await adminDb
    .collection("security_events")
    .where("createdAt", ">=", since)
    .orderBy("createdAt", "desc")
    .limit(limit)
    .get();
  return snap.docs.map((d) => d.data() as SecurityEvent);
}

/** Current threat level, cached for ten seconds so every page render shares one read. */
export function getThreatSnapshot(): Promise<LiveThreat> {
  return cached<LiveThreat>("threat:current", 10_000, async () => {
    const now = Date.now();
    const events = await eventsSince(now - HOUR_MS, HOUR_READ_LIMIT);
    return threatLevel(events, now);
  });
}

/**
 * Every figure the live console and the Overview show, counted from real
 * documents and cached for five seconds so many viewers cost one read pass.
 */
export function getLiveSnapshot(): Promise<LiveStatsPayload> {
  return cached<LiveStatsPayload>("live:stats", 5_000, async () => {
    const now = Date.now();
    const [hourEvents, dayEvents, alerts, blocked, traps, lastMinuteCount, hourCount, floodFlags] = await Promise.all([
      eventsSince(now - HOUR_MS, HOUR_READ_LIMIT),
      eventsSince(now - DAY_MS, DAY_READ_LIMIT),
      listRecentAlerts(100),
      listBlockedIps(),
      listTraps(),
      countEventsSince(now - MINUTE_MS),
      countEventsSince(now - HOUR_MS),
      recentFloodFlags(now - 10 * MINUTE_MS),
    ]);
    const ips = [...new Set([...hourEvents, ...dayEvents].map((e) => e.ip).filter((ip): ip is string => !!ip))].slice(0, 200);
    const [geo, flags, bruteForceFlags24h] = await Promise.all([
      getGeoForIps(ips),
      getFlagsForIps(ips, now),
      countBruteForceFlags(now - DAY_MS),
    ]);
    noteCloudAfterResponse(geo);
    return buildLiveStats({
      now,
      hourEvents,
      dayEvents,
      capped24h: dayEvents.length >= DAY_READ_LIMIT,
      alerts,
      blocked,
      traps,
      geo,
      flags,
      lastMinuteCount,
      hourCount,
      floodFlags,
      bruteForceFlags24h,
    });
  });
}
