import { adminDb } from "@/lib/firebase/admin";
import { cached } from "@/lib/server/cache";
import { HOUR_MS, HOUR_READ_LIMIT, threatLevel } from "@/lib/server/liveStats";
import type { LiveThreat } from "@/lib/liveTypes";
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
