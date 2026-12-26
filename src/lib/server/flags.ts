import { after } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { sanitizeIpId } from "@/lib/ip";
import { activeFlags } from "@/lib/flags";
import { getCached, invalidate, setCached } from "@/lib/server/cache";
import { isQuotaError, markQuotaExceeded } from "@/lib/server/quotaGuard";
import { cloudProvider } from "@/lib/server/flagRules";
import { ACTIVITY, saveCloudFlag, type IpActivityDoc } from "@/lib/server/ipActivity";
import type { AttackerFlag, GeoInfo } from "@/lib/types";

const CACHE_MS = 15_000;
const CHUNK = 50;
const MAX_CLOUD_WRITES = 20;

const key = (ip: string): string => "flags:" + ip;

/** Flags for many addresses at once: cached hits, one batched read for the rest. */
export async function getFlagsForIps(
  ips: ReadonlyArray<string>,
  now = Date.now(),
): Promise<Map<string, AttackerFlag[]>> {
  const out = new Map<string, AttackerFlag[]>();
  const misses: string[] = [];
  for (const ip of new Set(ips)) {
    const hit = getCached<AttackerFlag[]>(key(ip));
    if (hit) out.set(ip, hit);
    else misses.push(ip);
  }
  for (let i = 0; i < misses.length; i += CHUNK) {
    const chunk = misses.slice(i, i + CHUNK);
    const snaps = await adminDb.getAll(...chunk.map((ip) => adminDb.collection(ACTIVITY).doc(sanitizeIpId(ip))));
    snaps.forEach((snap, idx) => {
      const ip = chunk[idx];
      const data = snap.exists ? (snap.data() as Partial<IpActivityDoc>) : undefined;
      const flags = activeFlags(data?.flags, now);
      setCached(key(ip), flags, CACHE_MS);
      out.set(ip, flags);
    });
  }
  return out;
}

export async function getFlagsForIp(ip: string): Promise<AttackerFlag[]> {
  return (await getFlagsForIps([ip])).get(ip) ?? [];
}

/**
 * noteCloudFromGeo once the response has gone out. On serverless an instance
 * may freeze as soon as it answers, so a plain fire and forget call can lose
 * the write; `after` keeps the instance until the note is done. Outside a
 * request (unit tests, scripts) `after` throws and the note just runs.
 */
export function noteCloudAfterResponse(geo: Map<string, GeoInfo>): void {
  if (geo.size === 0) return;
  try {
    after(() => noteCloudFromGeo(geo));
  } catch {
    void noteCloudFromGeo(geo);
  }
}

/** Decide the cloud flag once per address, from geo data the caller already has. */
export async function noteCloudFromGeo(geo: Map<string, GeoInfo>, now = Date.now()): Promise<void> {
  try {
    const ips = [...geo.keys()];
    let writes = 0;
    for (let i = 0; i < ips.length && writes < MAX_CLOUD_WRITES; i += CHUNK) {
      const chunk = ips.slice(i, i + CHUNK);
      const snaps = await adminDb.getAll(...chunk.map((ip) => adminDb.collection(ACTIVITY).doc(sanitizeIpId(ip))));
      for (let j = 0; j < snaps.length && writes < MAX_CLOUD_WRITES; j++) {
        const snap = snaps[j];
        if (!snap.exists) continue;
        const doc = snap.data() as Partial<IpActivityDoc>;
        if (doc.cloudCheckedAt !== null && doc.cloudCheckedAt !== undefined) continue;
        const ip = chunk[j];
        const info = geo.get(ip);
        if (!info) continue;
        // A merge of the two cloud fields, never a copy of the document read
        // above: a detection may have stored new attempts or an alert id since.
        await saveCloudFlag(ip, cloudProvider(info.org, info.asn), now);
        invalidate(key(ip));
        writes++;
      }
    }
  } catch (err) {
    if (isQuotaError(err)) {
      markQuotaExceeded();
    } else {
      // eslint-disable-next-line no-console
      console.warn("[flags] cloud note skipped", err);
    }
  }
}
