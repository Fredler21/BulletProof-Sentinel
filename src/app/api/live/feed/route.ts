import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { getSessionUser } from "@/lib/server/session";
import { getGeoForIps } from "@/lib/server/geoip";
import { getFlagsForIps, noteCloudAfterResponse } from "@/lib/server/flags";
import { cached } from "@/lib/server/cache";
import { coordsFor } from "@/lib/server/liveStats";
import type { LiveFeedItem } from "@/lib/liveTypes";
import type { SecurityEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export type { LiveFeedItem } from "@/lib/liveTypes";

const DEFAULT_LIMIT = 120;
const MAX_LIMIT = 200;
const SINCE_LIMIT = 100;

async function toItems(events: SecurityEvent[]): Promise<LiveFeedItem[]> {
  const ips = events.map((e) => e.ip).filter((ip): ip is string => !!ip);
  const geoMap = await getGeoForIps(ips);
  const flags = await getFlagsForIps(ips);
  noteCloudAfterResponse(geoMap);
  return events.map((e) => {
    const geo = e.ip ? geoMap.get(e.ip) : undefined;
    const meta = e.metadata ?? {};
    const projectId = typeof meta.projectId === "string" ? meta.projectId : null;
    const projectName = typeof meta.projectName === "string" ? meta.projectName : null;
    return {
      id: e.id,
      type: e.type,
      severity: e.severity,
      ip: e.ip,
      route: e.route,
      message: e.message,
      createdAt: e.createdAt,
      projectId,
      projectName,
      geo: geo
        ? {
            country: geo.country,
            countryCode: geo.countryCode,
            city: geo.city,
            region: geo.region,
            org: geo.org,
            asn: geo.asn,
          }
        : null,
      coords: coordsFor(geo),
      flags: e.ip ? (flags.get(e.ip) ?? []) : [],
    };
  });
}

async function readEvents(limit: number, since: number | null): Promise<SecurityEvent[]> {
  let q = adminDb.collection("security_events").orderBy("createdAt", "desc");
  if (since !== null) q = q.where("createdAt", ">", since);
  const snap = await q.limit(limit).get();
  return snap.docs.map((d) => d.data() as SecurityEvent);
}

/**
 * The live stream. Without `since` it returns the newest `limit` events and
 * is cached for three seconds so several open consoles share one read. With
 * `since` (a millisecond timestamp) it returns only events recorded after
 * that moment, newest first, straight from Firestore, so the console sees a
 * new hit on its next poll.
 */
export async function GET(req: Request): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "auth" }, { status: 401 });

  const url = new URL(req.url);
  const rawLimit = Number(url.searchParams.get("limit") ?? DEFAULT_LIMIT);
  const limit = Math.min(Math.max(Number.isFinite(rawLimit) ? Math.floor(rawLimit) : DEFAULT_LIMIT, 1), MAX_LIMIT);
  const rawSince = url.searchParams.get("since");
  const since = rawSince !== null && /^\d+$/.test(rawSince) ? Number(rawSince) : null;

  const items =
    since !== null
      ? await toItems(await readEvents(SINCE_LIMIT, since))
      : await cached(`live:feed:${limit}`, 3_000, async () => toItems(await readEvents(limit, null)));

  return NextResponse.json({ items, serverTime: Date.now() });
}
