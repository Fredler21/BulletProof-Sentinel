import { Timestamp, type DocumentReference } from "firebase-admin/firestore";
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

/**
 * Every read, modify, write of one of these documents runs inside a
 * transaction (detections and auto rules) so two requests from one address
 * never overwrite each other. The cloud note is a merge write of its own
 * two fields instead.
 */
export function activityRef(ip: string): DocumentReference {
  return adminDb.collection(ACTIVITY).doc(sanitizeIpId(ip));
}

/** Older documents only have the six original fields; fill the rest. */
export function activityFrom(
  ip: string,
  data: Partial<IpActivityDoc> | undefined,
  now = Date.now(),
): IpActivityDoc {
  return { ...emptyActivity(ip, now), ...(data ?? {}) };
}

export async function loadActivity(ip: string): Promise<IpActivityDoc> {
  const snap = await activityRef(ip).get();
  return activityFrom(ip, snap.data() as Partial<IpActivityDoc> | undefined);
}

/** Kept 30 days after the address was last seen, like security events. */
export const ACTIVITY_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The document as a writer stores it. `expiresAt` drives the Firestore TTL
 * policy on ip_activity.expiresAt (enable it like the security_events one),
 * so a quiet address's document goes away after 30 days.
 */
export function activityData(
  activity: IpActivityDoc,
  now = Date.now(),
): IpActivityDoc & { expiresAt: Timestamp } {
  return { ...activity, lastUpdated: now, expiresAt: Timestamp.fromMillis(now + ACTIVITY_RETENTION_MS) };
}

export async function saveActivity(activity: IpActivityDoc): Promise<void> {
  await activityRef(activity.ip).set(activityData(activity));
}

/** The cloud decision: only flags.cloud and cloudCheckedAt, merged into the document. */
export async function saveCloudFlag(ip: string, provider: string | null, now: number): Promise<void> {
  await activityRef(ip).set(
    provider ? { flags: { cloud: { provider } }, cloudCheckedAt: now } : { cloudCheckedAt: now },
    { merge: true },
  );
}
