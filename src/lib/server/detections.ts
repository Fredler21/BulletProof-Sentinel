import { adminDb } from "@/lib/firebase/admin";
import { FLAG_LABEL } from "@/lib/flags";
import type { FloodReport } from "@/lib/floodWindow";
import { createAlert, patchAlert } from "@/lib/server/alertStore";
import { invalidate } from "@/lib/server/cache";
import { getDetectionSettings } from "@/lib/server/detectionSettings";
import { recordSecurityEvent } from "@/lib/server/events";
import {
  DAY_MS,
  distinctRecentPaths,
  pushDay,
  pushLoginAttempt,
  pushRecentPath,
  REPEAT_MIN_DAYS,
  SCANNER_MIN_PATHS,
} from "@/lib/server/flagRules";
import {
  ACTIVITY,
  isLoopback,
  loadActivity,
  saveActivity,
  type IpActivityDoc,
  type IpFlags,
} from "@/lib/server/ipActivity";
import { notifyAlert } from "@/lib/server/notify";
import { isTorExit } from "@/lib/server/torExits";
import type { AlertItem, AttackerFlag, DetectionSettings, SecurityEvent } from "@/lib/types";

/**
 * Attacker flags. Runs after every recorded security event: one read of the
 * ip_activity document, the rules below in order, one write.
 */

export const DETECTION_SOURCE = "detection";

/** Events from an IP with a flood alert this recent raise no alert of their own. */
const FLOOD_ALERT_WINDOW_MS = 30 * 60_000;

export interface DetectionOutcome {
  activity: IpActivityDoc | null;
  suppressEventAlert: boolean;
  raised: AttackerFlag[];
}

function nothing(): DetectionOutcome {
  return { activity: null, suppressEventAlert: false, raised: [] };
}

/**
 * Hostile event types that carry a usable client address. A loopback address
 * means the real client is unknown, and a beacon may report an address chosen
 * by the caller; neither may ever flag anyone. detection.flagged and system
 * events are not counted, so recording a flag never recurses.
 */
export function isCountedForDetections(event: SecurityEvent): boolean {
  const t = event.type;
  const counted =
    t.startsWith("honeypot.") ||
    t.startsWith("auth.") ||
    t === "tripwire.triggered" ||
    t === "flood.detected";
  if (!counted || !event.ip || isLoopback(event.ip)) return false;
  return event.metadata?.ipSource !== "reported";
}

export function bruteForceTitle(
  route: string | null,
  ip: string,
  count: number,
  windowStartedAt: number,
  now: number,
): string {
  const m = Math.max(1, Math.ceil((now - windowStartedAt) / 60_000));
  return `Brute force against ${route ?? "the sign in"} from ${ip} (${count} attempts in ${m} min)`;
}

/** IPs whose brute force flag was last seen at or after `sinceMs`. */
export async function countBruteForceFlags(sinceMs: number): Promise<number> {
  const snap = await adminDb
    .collection(ACTIVITY)
    .where("flags.bruteForce.lastAt", ">=", sinceMs)
    .count()
    .get();
  return snap.data().count;
}

/** Events recorded at or after `sinceMs`, counted by the database without reading them. */
export async function countEventsSince(sinceMs: number): Promise<number> {
  const snap = await adminDb.collection("security_events").where("createdAt", ">=", sinceMs).count().get();
  return snap.data().count;
}

/** Addresses with a flood flag seen at or after `sinceMs`, newest first. */
export async function recentFloodFlags(
  sinceMs: number,
  limit = 5,
): Promise<{ ip: string; peakPerMinute: number; path: string | null; lastAt: number }[]> {
  const snap = await adminDb
    .collection(ACTIVITY)
    .where("flags.flood.lastAt", ">=", sinceMs)
    .orderBy("flags.flood.lastAt", "desc")
    .limit(limit)
    .get();
  const out: { ip: string; peakPerMinute: number; path: string | null; lastAt: number }[] = [];
  for (const doc of snap.docs) {
    const data = doc.data() as IpActivityDoc;
    const flood = data.flags?.flood;
    if (!flood) continue;
    out.push({ ip: data.ip ?? doc.id, peakPerMinute: flood.peakPerMinute, path: flood.path ?? null, lastAt: flood.lastAt });
  }
  // Two floods in the same millisecond tie on lastAt; the bigger one leads.
  out.sort((a, b) => b.lastAt - a.lastAt || b.peakPerMinute - a.peakPerMinute);
  return out;
}

function within(at: number | null, windowMs: number, now: number): boolean {
  return at !== null && now - at < windowMs;
}

function dedupeMs(settings: DetectionSettings): number {
  return settings.alertDedupeHours * 60 * 60_000;
}

/**
 * Hostile in themselves. Sign in successes and sign ups are still counted
 * (the document is loaded for them) but never make an address a repeat offender.
 */
function isHostile(event: SecurityEvent): boolean {
  const t = event.type;
  return (
    t.startsWith("honeypot.") ||
    t === "tripwire.triggered" ||
    t === "flood.detected" ||
    t === "auth.login.failure"
  );
}

/** The attempts a brute force alert summarises. */
function isLoginAttempt(event: SecurityEvent): boolean {
  return event.type === "honeypot.credentials" || event.type === "auth.login.failure";
}

/**
 * The path the attacker typed. Decoy credentials are stored under the trap
 * path and carry the public one (/wp-login.php, /xmlrpc.php) in metadata.
 */
function attackedPath(event: SecurityEvent): string | null {
  const publicPath = event.metadata?.publicPath;
  return typeof publicPath === "string" && publicPath !== "" ? publicPath : event.route;
}

/** Rule 1: hostile events seen on REPEAT_MIN_DAYS different days. */
function applyRepeat(
  activity: IpActivityDoc,
  event: SecurityEvent,
  now: number,
  raised: AttackerFlag[],
): void {
  if (!isHostile(event)) return;
  activity.daysSeen = pushDay(activity.daysSeen, now);
  const n = activity.daysSeen.length;
  if (n < REPEAT_MIN_DAYS) return;
  if (!activity.flags.repeat) raised.push("repeat");
  activity.flags.repeat = { daysSeen: n };
}

/** Rule 2: SCANNER_MIN_PATHS different decoy paths inside the scanner window. */
function applyScanner(
  activity: IpActivityDoc,
  event: SecurityEvent,
  now: number,
  raised: AttackerFlag[],
): void {
  if (!event.type.startsWith("honeypot.")) return;
  activity.recentPaths = pushRecentPath(activity.recentPaths, event.route ?? "/", now);
  const distinctPaths = distinctRecentPaths(activity.recentPaths, now);
  if (distinctPaths < SCANNER_MIN_PATHS) return;
  const prev = activity.flags.scanner;
  if (!prev) raised.push("scanner");
  activity.flags.scanner = { since: prev?.since ?? now, lastAt: now, distinctPaths };
}

/**
 * Rule 2b: the Tor exit list, checked at most once a day per address. The
 * flag is raised only when it was absent before.
 */
async function applyTor(
  activity: IpActivityDoc,
  ip: string,
  now: number,
  raised: AttackerFlag[],
): Promise<void> {
  if (activity.torCheckedAt !== null && now - activity.torCheckedAt < DAY_MS) return;
  if (await isTorExit(ip)) {
    if (!activity.flags.tor) raised.push("tor");
    activity.flags.tor = { checkedAt: now };
  } else {
    delete activity.flags.tor;
  }
  activity.torCheckedAt = now;
}

/**
 * Rule 3: decoy credential posts and real sign in failures inside the brute
 * force window. One alert per IP per dedupe window; later attempts update
 * that alert's title instead of raising another. A new alert goes on
 * `toNotify`; its webhook is sent only after the document is saved.
 */
async function applyBruteForce(
  activity: IpActivityDoc,
  event: SecurityEvent,
  settings: DetectionSettings,
  now: number,
  raised: AttackerFlag[],
  toNotify: AlertItem[],
): Promise<void> {
  if (!isLoginAttempt(event)) return;
  activity.loginAttempts = pushLoginAttempt(
    activity.loginAttempts,
    now,
    settings.bruteForceWindowMin * 60_000,
  );
  const count = activity.loginAttempts.length;
  if (count < settings.bruteForceThreshold) return;
  const windowStartedAt = activity.loginAttempts[0];

  const target = attackedPath(event);
  const alertId = activity.bruteForceAlertId;
  if (alertId && within(activity.bruteForceAlertAt, dedupeMs(settings), now)) {
    const prev = activity.flags.bruteForce;
    const route = prev?.route ?? target;
    activity.flags.bruteForce = { since: prev?.since ?? now, count, lastAt: now, route };
    await patchAlert(alertId, {
      title: bruteForceTitle(route, activity.ip, count, windowStartedAt, now),
    });
    return;
  }

  activity.flags.bruteForce = { since: now, count, lastAt: now, route: target };
  const alert = await createAlert({
    title: bruteForceTitle(target, activity.ip, count, windowStartedAt, now),
    severity: "high",
    source: DETECTION_SOURCE,
    createdAt: now,
    acknowledged: false,
    eventId: event.id,
    ip: activity.ip,
    status: "open",
    assigneeUid: null,
    assigneeName: null,
    notesCount: 0,
  });
  activity.bruteForceAlertId = alert.id;
  activity.bruteForceAlertAt = now;
  toNotify.push(alert);
  raised.push("bruteForce");
}

/**
 * Rule 3b: a real sign in within an hour of the brute force flag turns its
 * alert critical and sends a second webhook (after the save, like the first).
 */
async function applySuccessEscalation(
  activity: IpActivityDoc,
  event: SecurityEvent,
  now: number,
  toNotify: AlertItem[],
): Promise<void> {
  if (event.type !== "auth.login.success") return;
  const flag = activity.flags.bruteForce;
  const alertId = activity.bruteForceAlertId;
  if (!flag || !alertId || now - flag.since >= 60 * 60_000) return;
  const alert = await patchAlert(alertId, {
    severity: "critical",
    title: "Brute force followed by a successful sign in from " + activity.ip,
  });
  if (alert) toNotify.push(alert);
}

/** The flood alert title; once the alert exists the count is the peak. */
function floodTitle(path: string, count: number, ip: string): string {
  return "HTTP flood on " + path + ": " + count + " req/min from " + ip;
}

/**
 * Rule 3c: a flood report from the edge middleware. One alert per IP per
 * thirty minutes; a later report inside that window rewrites the alert's
 * title with the new peak instead of raising another. The flag is raised
 * again only when it was absent or had been quiet for a day. A new alert
 * goes on `toNotify`, like the brute force one.
 */
async function applyFlood(
  activity: IpActivityDoc,
  event: SecurityEvent,
  now: number,
  raised: AttackerFlag[],
  toNotify: AlertItem[],
): Promise<void> {
  if (event.type !== "flood.detected") return;
  const count = typeof event.metadata?.count === "number" ? event.metadata.count : 0;
  const prev = activity.flags.flood;
  const kept = prev && now - prev.lastAt < DAY_MS ? prev : undefined;
  if (!kept) raised.push("flood");
  const peak = Math.max(kept?.peakPerMinute ?? 0, count);
  activity.flags.flood = { since: kept?.since ?? now, peakPerMinute: peak, lastAt: now, path: event.route };

  const alertId = activity.floodAlertId;
  if (alertId && within(activity.floodAlertAt, FLOOD_ALERT_WINDOW_MS, now)) {
    await patchAlert(alertId, { title: floodTitle(event.route ?? "/", peak, activity.ip) });
    return;
  }

  const alert = await createAlert({
    title: event.message,
    severity: "high",
    source: DETECTION_SOURCE,
    createdAt: now,
    acknowledged: false,
    eventId: event.id,
    ip: activity.ip,
    status: "open",
    assigneeUid: null,
    assigneeName: null,
    notesCount: 0,
  });
  activity.floodAlertId = alert.id;
  activity.floodAlertAt = now;
  toNotify.push(alert);
}

/** The number carried in a detection.flagged event's metadata. */
function flagCount(flags: IpFlags, flag: AttackerFlag): number {
  switch (flag) {
    case "bruteForce":
      return flags.bruteForce?.count ?? 0;
    case "flood":
      return flags.flood?.peakPerMinute ?? 0;
    case "scanner":
      return flags.scanner?.distinctPaths ?? 0;
    case "repeat":
      return flags.repeat?.daysSeen ?? 0;
    case "tor":
    case "cloud":
      return 1;
  }
}

export async function applyDetections(
  event: SecurityEvent,
  now = Date.now(),
): Promise<DetectionOutcome> {
  // Uncounted events (detection.flagged, system, no usable IP) stop here,
  // before any read.
  const ip = event.ip;
  if (!ip || !isCountedForDetections(event)) return nothing();

  const settings = await getDetectionSettings();
  const activity = await loadActivity(ip);
  const raised: AttackerFlag[] = [];
  const toNotify: AlertItem[] = [];

  applyRepeat(activity, event, now, raised);
  applyScanner(activity, event, now, raised);
  await applyTor(activity, ip, now, raised);
  await applyBruteForce(activity, event, settings, now, raised, toNotify);
  await applySuccessEscalation(activity, event, now, toNotify);
  await applyFlood(activity, event, now, raised, toNotify);

  // Rule 4: a live brute force alert stands in for further login attempts
  // from that IP; a live flood alert stands in for any of its events. A
  // flood report never raises the generic alert: rule 3c owns its alert.
  const suppressEventAlert =
    event.type === "flood.detected" ||
    (isLoginAttempt(event) && within(activity.bruteForceAlertAt, dedupeMs(settings), now)) ||
    within(activity.floodAlertAt, FLOOD_ALERT_WINDOW_MS, now);

  // Rule 5: one write, fresh chips on the next poll, then the webhooks and one
  // stream row per new flag. Webhooks wait for the save so a concurrent attempt
  // from the same IP sees the stored alert id during the slow outbound call.
  await saveActivity(activity);
  invalidate("flags:" + ip);
  for (const alert of toNotify) await notifyAlert(alert, event);
  for (const flag of raised) {
    await recordSecurityEvent({
      type: "detection.flagged",
      severity: "medium",
      message: FLAG_LABEL[flag] + " flag raised for " + ip,
      ip,
      metadata: { flag, ip, count: flagCount(activity.flags, flag) },
    });
  }

  return { activity, suppressEventAlert, raised };
}

/**
 * A flood report from the edge middleware (through /api/internal/flood).
 * The event goes through recordSecurityEvent like any other; applyDetections
 * turns it into the flood flag and its one alert.
 */
export async function recordFlood(report: FloodReport): Promise<void> {
  const { ip, count, topPaths } = report;
  const path = topPaths[0] ?? "/";
  await recordSecurityEvent({
    type: "flood.detected",
    severity: "high",
    message: floodTitle(path, count, ip),
    ip,
    route: path,
    metadata: { count, topPaths: topPaths.join(" ") },
  });
}
