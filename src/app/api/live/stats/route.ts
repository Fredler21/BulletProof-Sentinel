import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { getSessionUser } from "@/lib/server/session";
import { listBlockedIps } from "@/lib/server/blocklist";
import { listRecentAlerts } from "@/lib/server/events";
import { getGeoForIps } from "@/lib/server/geoip";
import { listTraps } from "@/lib/server/honeypots";
import { cached } from "@/lib/server/cache";
import {
  buildLiveStats,
  DAY_MS,
  DAY_READ_LIMIT,
  HOUR_MS,
  HOUR_READ_LIMIT,
} from "@/lib/server/liveStats";
import type { LiveStatsPayload } from "@/lib/liveTypes";
import type { SecurityEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function eventsSince(since: number, limit: number): Promise<SecurityEvent[]> {
  const snap = await adminDb
    .collection("security_events")
    .where("createdAt", ">=", since)
    .orderBy("createdAt", "desc")
    .limit(limit)
    .get();
  return snap.docs.map((d) => d.data() as SecurityEvent);
}

/**
 * Numbers for the live console. Every figure is counted from real documents
 * in the last hour and the last 24 hours; nothing is estimated. Cached for
 * five seconds so a room full of consoles costs one read pass.
 */
export async function GET(): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "auth" }, { status: 401 });

  const payload = await cached<LiveStatsPayload>("live:stats", 5_000, async () => {
    const now = Date.now();
    const [hourEvents, dayEvents, alerts, blocked, traps] = await Promise.all([
      eventsSince(now - HOUR_MS, HOUR_READ_LIMIT),
      eventsSince(now - DAY_MS, DAY_READ_LIMIT),
      listRecentAlerts(100),
      listBlockedIps(),
      listTraps(),
    ]);
    const ips = [...new Set([...hourEvents, ...dayEvents].map((e) => e.ip).filter((ip): ip is string => !!ip))].slice(0, 200);
    const geo = await getGeoForIps(ips);
    return buildLiveStats({
      now,
      hourEvents,
      dayEvents,
      capped24h: dayEvents.length >= DAY_READ_LIMIT,
      alerts,
      blocked,
      traps,
      geo,
    });
  });

  return NextResponse.json({ ...payload, serverTime: Date.now() });
}
