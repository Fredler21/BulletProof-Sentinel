import type { Transaction } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { FLAG_LABEL } from "@/lib/flags";
import type { FloodReport } from "@/lib/floodWindow";
import { alertRef, newAlertRef } from "@/lib/server/alertStore";
import { invalidate, invalidatePrefix } from "@/lib/server/cache";
import { getDetectionSettings } from "@/lib/server/detectionSettings";
import { failFastOnQuota } from "@/lib/server/quotaGuard";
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
  activityData,
  activityFrom,
  activityRef,
  isLoopback,
  type IpActivityDoc,
  type IpFlags,
} from "@/lib/server/ipActivity";
import { notifyAlert } from "@/lib/server/notify";
import { isTorExit } from "@/lib/server/torExits";
import type { AlertItem, AttackerFlag, DetectionSettings, SecurityEvent } from "@/lib/types";

/**
 * Attacker flags. Runs after every recorded security event: one transaction
 * that reads the ip_activity document (and the alert the event may update),
 * runs the rules below in order and writes once. Webhooks and flag rows
 * follow the commit.
 */

export const DETECTION_SOURCE = "detection";

/** Events from an IP with a flood alert this recent raise no alert of their own. */
const FLOOD_ALERT_WINDOW_MS = 30 * 60_000;

export interface DetectionOutcome {
  activity: IpActivityDoc | null;
  suppressEventAlert: boolean;
  raised: AttackerFlag[];
}

type AlertPatch = Partial<Pick<AlertItem, "title" | "severity">>;

/**
 * The one alert an event can create or change. A login attempt touches the
 * brute force alert, a sign in success its escalation, a flood report the
 * flood alert; nothing touches two.
 */
interface AlertBook {
  /** The stored alert the event may update, read in the transaction; null when absent. */
  stored: AlertItem | null;
  /** The id a new alert takes. Chosen before the transaction, so a retry rewrites one document. */
  newId: string;
  write:
    | { kind: "create"; alert: AlertItem }
    | { kind: "patch"; patch: AlertPatch; notify: boolean }
    | null;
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

function detectionAlert(id: string, title: string, event: SecurityEvent, ip: string, now: number): AlertItem {
  return {
    id,
    title,
    severity: "high",
    source: DETECTION_SOURCE,
    createdAt: now,
    acknowledged: false,
    eventId: event.id,
    ip,
    status: "open",
    assigneeUid: null,
    assigneeName: null,
    notesCount: 0,
  };
}

/** The stored alert an event of this type may update. */
function storedAlertId(activity: IpActivityDoc, event: SecurityEvent): string | null {
  if (isLoginAttempt(event) || event.type === "auth.login.success") return activity.bruteForceAlertId;
  if (event.type === "flood.detected") return activity.floodAlertId;
  return null;
}

/**
 * Rule 3: decoy credential posts and real sign in failures inside the brute
 * force window. One alert per IP per dedupe window; later attempts update
 * that alert's title instead of raising another. A new alert's webhook is
 * sent only after the transaction commits.
 */
function applyBruteForce(
  activity: IpActivityDoc,
  event: SecurityEvent,
  settings: DetectionSettings,
  now: number,
  raised: AttackerFlag[],
  book: AlertBook,
): void {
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
  // A resolved alert stays closed: further attempts raise a new one.
  if (
    activity.bruteForceAlertId &&
    within(activity.bruteForceAlertAt, dedupeMs(settings), now) &&
    book.stored?.status !== "resolved"
  ) {
    const prev = activity.flags.bruteForce;
    const route = prev?.route ?? target;
    activity.flags.bruteForce = { since: prev?.since ?? now, count, lastAt: now, route };
    if (book.stored) {
      book.write = {
        kind: "patch",
        patch: { title: bruteForceTitle(route, activity.ip, count, windowStartedAt, now) },
        notify: false,
      };
    }
    return;
  }

  activity.flags.bruteForce = { since: now, count, lastAt: now, route: target };
  const alert = detectionAlert(
    book.newId,
    bruteForceTitle(target, activity.ip, count, windowStartedAt, now),
    event,
    activity.ip,
    now,
  );
  book.write = { kind: "create", alert };
  activity.bruteForceAlertId = alert.id;
  activity.bruteForceAlertAt = now;
  raised.push("bruteForce");
}

/**
 * Rule 3b: a real sign in within an hour of the brute force flag turns its
 * alert critical and sends a second webhook (after the commit, like the first).
 * Once: an alert that is already critical, or resolved, is left alone.
 */
function applySuccessEscalation(
  activity: IpActivityDoc,
  event: SecurityEvent,
  now: number,
  book: AlertBook,
): void {
  if (event.type !== "auth.login.success") return;
  const flag = activity.flags.bruteForce;
  if (!flag || !book.stored || now - flag.since >= 60 * 60_000) return;
  if (book.stored.status === "resolved" || book.stored.severity === "critical") return;
  book.write = {
    kind: "patch",
    patch: { severity: "critical", title: "Brute force followed by a successful sign in from " + activity.ip },
    notify: true,
  };
}

/** The flood alert title; once the alert exists the count is the peak. */
function floodTitle(path: string, count: number, ip: string): string {
  return "HTTP flood on " + path + ": " + count + " req/min from " + ip;
}

/**
 * Rule 3c: a flood report from the edge middleware. One alert per IP per
 * thirty minutes; a later report inside that window rewrites the alert's
 * title with the new peak instead of raising another. The flag is raised
 * again only when it was absent or had been quiet for a day. A new alert's
 * webhook waits for the commit, like the brute force one.
 */
function applyFlood(
  activity: IpActivityDoc,
  event: SecurityEvent,
  now: number,
  raised: AttackerFlag[],
  book: AlertBook,
): void {
  if (event.type !== "flood.detected") return;
  const count = typeof event.metadata?.count === "number" ? event.metadata.count : 0;
  const prev = activity.flags.flood;
  const kept = prev && now - prev.lastAt < DAY_MS ? prev : undefined;
  if (!kept) raised.push("flood");
  const peak = Math.max(kept?.peakPerMinute ?? 0, count);
  activity.flags.flood = { since: kept?.since ?? now, peakPerMinute: peak, lastAt: now, path: event.route };

  // As with brute force, a resolved flood alert is never retitled.
  if (
    activity.floodAlertId &&
    within(activity.floodAlertAt, FLOOD_ALERT_WINDOW_MS, now) &&
    book.stored?.status !== "resolved"
  ) {
    if (book.stored) {
      book.write = { kind: "patch", patch: { title: floodTitle(event.route ?? "/", peak, activity.ip) }, notify: false };
    }
    return;
  }

  const alert = detectionAlert(book.newId, event.message, event, activity.ip, now);
  book.write = { kind: "create", alert };
  activity.floodAlertId = alert.id;
  activity.floodAlertAt = now;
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
  const newAlert = newAlertRef();

  // Firestore transactions read everything before they write and may run the
  // callback again on contention, so the callback only reads through `tx`,
  // computes, then writes through `tx`. Nothing in it writes on its own.
  // A quota error ends it at once rather than being retried for minutes.
  const result = await adminDb.runTransaction(failFastOnQuota(async (tx: Transaction) => {
    const ref = activityRef(ip);
    const snap = await tx.get(ref);
    const activity = activityFrom(ip, snap.data() as Partial<IpActivityDoc> | undefined, now);
    const storedId = storedAlertId(activity, event);
    const storedSnap = storedId ? await tx.get(alertRef(storedId)) : null;
    const book: AlertBook = {
      stored: storedSnap?.exists ? (storedSnap.data() as AlertItem) : null,
      newId: newAlert.id,
      write: null,
    };
    const raised: AttackerFlag[] = [];

    applyRepeat(activity, event, now, raised);
    applyScanner(activity, event, now, raised);
    await applyTor(activity, ip, now, raised);
    applyBruteForce(activity, event, settings, now, raised, book);
    applySuccessEscalation(activity, event, now, book);
    applyFlood(activity, event, now, raised, book);

    // Rule 4: a live brute force alert stands in for further login attempts
    // from that IP; a live flood alert stands in for any of its events. A
    // flood report never raises the generic alert: rule 3c owns its alert.
    const suppressEventAlert =
      event.type === "flood.detected" ||
      (isLoginAttempt(event) && within(activity.bruteForceAlertAt, dedupeMs(settings), now)) ||
      within(activity.floodAlertAt, FLOOD_ALERT_WINDOW_MS, now);

    // Rule 5: one write for the activity document and at most one for an alert.
    let notify: AlertItem | null = null;
    if (book.write?.kind === "create") {
      tx.set(newAlert, book.write.alert);
      notify = book.write.alert;
    } else if (book.write?.kind === "patch" && book.stored) {
      tx.update(alertRef(book.stored.id), book.write.patch);
      if (book.write.notify) notify = { ...book.stored, ...book.write.patch };
    }
    tx.set(ref, activityData(activity, now));
    return { activity, raised, suppressEventAlert, notify, alertWritten: book.write !== null };
  }));

  // After the commit: fresh chips and lists on the next poll, then the webhook
  // and one stream row per new flag.
  invalidate("flags:" + ip);
  if (result.alertWritten) invalidatePrefix("alerts:");
  if (result.notify) await notifyAlert(result.notify, event);
  for (const flag of result.raised) {
    await recordSecurityEvent({
      type: "detection.flagged",
      severity: "medium",
      message: FLAG_LABEL[flag] + " flag raised for " + ip,
      ip,
      metadata: { flag, ip, count: flagCount(result.activity.flags, flag) },
    });
  }

  return { activity: result.activity, suppressEventAlert: result.suppressEventAlert, raised: result.raised };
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
