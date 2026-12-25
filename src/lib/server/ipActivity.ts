import { adminDb } from "@/lib/firebase/admin";
import { sanitizeIpId } from "@/lib/ip";

export { isLoopback } from "@/lib/ip";

export const ACTIVITY = "ip_activity";

export interface IpFlags {
  bruteForce?: { since: number; count: number; lastAt: number; route: string | null };
  flood?: { since: number; peakPerMinute: number; lastAt: number; path: string | null };
  scanner?: { since: number; lastAt: number; distinctPaths: number };
  tor?: { checkedAt: number };
  repeat?: { daysSeen: number };
  cloud?: { provider: string };
}

export interface IpActivityDoc {
  ip: string;
  honeypotCount: number;
  honeypotWindowStart: number;
  authFailCount: number;
  authFailWindowStart: number;
  lastUpdated: number;
  flags: IpFlags;
  daysSeen: string[];
  recentPaths: { path: string; at: number }[];
  loginAttempts: number[];
  torCheckedAt: number | null;
  cloudCheckedAt: number | null;
  bruteForceAlertId: string | null;
  bruteForceAlertAt: number | null;
  floodAlertId: string | null;
  floodAlertAt: number | null;
}

export function emptyActivity(ip: string, now: number): IpActivityDoc {
  return {
    ip,
    honeypotCount: 0,
    honeypotWindowStart: now,
    authFailCount: 0,
    authFailWindowStart: now,
    lastUpdated: now,
    flags: {},
    daysSeen: [],
    recentPaths: [],
    loginAttempts: [],
    torCheckedAt: null,
    cloudCheckedAt: null,
    bruteForceAlertId: null,
    bruteForceAlertAt: null,
    floodAlertId: null,
    floodAlertAt: null,
  };
}

/** Older documents only have the six original fields; fill the rest. */
export async function loadActivity(ip: string): Promise<IpActivityDoc> {
  const snap = await adminDb.collection(ACTIVITY).doc(sanitizeIpId(ip)).get();
  const now = Date.now();
  const data = snap.data() as Partial<IpActivityDoc> | undefined;
  return { ...emptyActivity(ip, now), ...(data ?? {}) };
}

export async function saveActivity(activity: IpActivityDoc): Promise<void> {
  await adminDb
    .collection(ACTIVITY)
    .doc(sanitizeIpId(activity.ip))
    .set({ ...activity, lastUpdated: Date.now() });
}
