import { randomUUID } from "node:crypto";
import { adminDb } from "@/lib/firebase/admin";
import { Timestamp, type DocumentReference } from "firebase-admin/firestore";
import { createAlert } from "@/lib/server/alertStore";
import { applyAutoRules } from "@/lib/server/autoRules";
import { cached, invalidatePrefix } from "@/lib/server/cache";
import { applyDetections, type DetectionOutcome } from "@/lib/server/detections";
import { getOrdered } from "@/lib/server/firestoreQuery";
import { notifyAlert } from "@/lib/server/notify";
import {
  isInQuotaBackoff,
  isQuotaError,
  markQuotaExceeded,
} from "@/lib/server/quotaGuard";
import type {
  AlertItem,
  SecurityEvent,
  SecurityEventType,
  ThreatSeverity,
} from "@/lib/types";

const EVENTS = "security_events";
const ALERTS = "alerts";

export interface RecordEventInput {
  type: SecurityEventType;
  severity: ThreatSeverity;
  message: string;
  ip?: string | null;
  userAgent?: string | null;
  route?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
  ownerUid?: string | null;
}

let warnedDetection = 0;
function warnDetectionFailed(err: unknown): void {
  // A detection bug must leave a trace, but at most once a minute, like the
  // outage warning below.
  const now = Date.now();
  if (now - warnedDetection < 60_000) return;
  warnedDetection = now;
  // eslint-disable-next-line no-console
  console.error(
    "[recordSecurityEvent] attacker detection failed; the event was still recorded:",
    err instanceof Error ? err.message : err,
  );
}

let warnedUnavailable = 0;
function warnUnavailable(err: unknown): void {
  // Log at most once a minute so an outage doesn't flood the function logs.
  const now = Date.now();
  if (now - warnedUnavailable < 60_000) return;
  warnedUnavailable = now;
  // eslint-disable-next-line no-console
  console.error(
    "[recordSecurityEvent] Firestore unavailable; events are being dropped:",
    err instanceof Error ? err.message : err,
  );
}

/**
 * Persists a security event (and an alert for high/critical ones).
 * This function never throws: trap handlers call it on the hot path and a
 * storage failure must degrade silently rather than leak a 500 page.
 */
export async function recordSecurityEvent(
  input: RecordEventInput,
): Promise<SecurityEvent> {
  const now = Date.now();
  let doc: DocumentReference | null = null;
  try {
    doc = adminDb.collection(EVENTS).doc();
  } catch (err) {
    warnUnavailable(err);
  }
  const event: SecurityEvent = {
    id: doc?.id ?? randomUUID(),
    type: input.type,
    severity: input.severity,
    ip: input.ip ?? null,
    userAgent: input.userAgent ?? null,
    route: input.route ?? null,
    message: input.message,
    metadata: input.metadata ?? {},
    createdAt: now,
    ownerUid: input.ownerUid ?? null,
  };

  // If we recently saw a quota-exceeded error, skip writes for the backoff
  // window so we don't keep hammering Firestore (which both wastes the rate
  // limit and slows the trap response).
  if (!doc || isInQuotaBackoff()) {
    return event;
  }

  try {
    // 30 day retention via Firestore TTL on the `expiresAt` field (enable the
    // TTL policy on security_events.expiresAt in the Firebase console).
    const expiresAt = Timestamp.fromMillis(now + 30 * 24 * 60 * 60 * 1000);
    await doc.set({ ...event, expiresAt });
    // The lists are cached to absorb dashboard reloads; a write must not
    // leave the operator looking at a stale list for the cache lifetime.
    invalidatePrefix("events:");
  } catch (err) {
    if (isQuotaError(err)) {
      markQuotaExceeded();
      // eslint-disable-next-line no-console
      console.warn(
        "[quota] Firestore write skipped, RESOURCE_EXHAUSTED. Backing off.",
      );
      return event;
    }
    warnUnavailable(err);
    return event;
  }

  // Best effort: attacker flags. An IP that already carries a brute force or
  // flood alert gets that alert updated instead of one alert per attempt.
  let outcome: DetectionOutcome = { activity: null, suppressEventAlert: false, raised: [] };
  try {
    outcome = await applyDetections(event);
  } catch (err) {
    // Never block event recording.
    if (isQuotaError(err)) markQuotaExceeded();
    else warnDetectionFailed(err);
  }

  if (
    !outcome.suppressEventAlert &&
    (input.severity === "high" || input.severity === "critical")
  ) {
    try {
      const alert = await createAlertFromEvent(event);
      await notifyAlert(alert, event);
    } catch (err) {
      if (isQuotaError(err)) markQuotaExceeded();
      // eslint-disable-next-line no-console
      else console.error("[recordSecurityEvent] alert write failed", err);
    }
  }

  // Best-effort: run autonomous response rules (auto-block, etc.)
  try {
    await applyAutoRules(event);
  } catch (err) {
    if (isQuotaError(err)) markQuotaExceeded();
    /* never block event recording */
  }

  return event;
}

export async function listRecentEvents(limit = 50): Promise<SecurityEvent[]> {
  // Cache 20s, dashboard pages re-render frequently and this absorbs reloads.
  return cached(`events:recent:${limit}`, 20_000, async () => {
    const snap = await adminDb
      .collection(EVENTS)
      .orderBy("createdAt", "desc")
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as SecurityEvent);
  });
}

export async function listEventsForRoute(
  route: string,
  limit = 200,
): Promise<SecurityEvent[]> {
  return cached(`events:route:${route}:${limit}`, 30_000, async () => {
    // Composite index: security_events (route ASC, createdAt DESC).
    const snap = await adminDb
      .collection(EVENTS)
      .where("route", "==", route)
      .orderBy("createdAt", "desc")
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as SecurityEvent);
  });
}

export async function listEventsForProject(
  projectId: string,
  limit = 500,
): Promise<SecurityEvent[]> {
  return cached(`events:project:${projectId}:${limit}`, 30_000, async () => {
    // Composite index: security_events (metadata.projectId ASC, createdAt DESC).
    const snap = await adminDb
      .collection(EVENTS)
      .where("metadata.projectId", "==", projectId)
      .orderBy("createdAt", "desc")
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as SecurityEvent);
  });
}

async function createAlertFromEvent(event: SecurityEvent): Promise<AlertItem> {
  return createAlert({
    title: event.message,
    severity: event.severity,
    source: event.type,
    createdAt: event.createdAt,
    acknowledged: false,
    eventId: event.id,
    ip: event.ip,
    status: "open",
    assigneeUid: null,
    assigneeName: null,
    notesCount: 0,
  });
}

export async function listRecentAlerts(limit = 25): Promise<AlertItem[]> {
  return cached(`alerts:recent:${limit}`, 20_000, async () => {
    const snap = await adminDb
      .collection(ALERTS)
      .orderBy("createdAt", "desc")
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as AlertItem);
  });
}

export async function acknowledgeAlert(id: string): Promise<void> {
  await adminDb.collection(ALERTS).doc(id).update({ acknowledged: true });
}

/**
 * Recent events from one source address, newest first.
 * Composite index: security_events (ip ASC, createdAt DESC).
 */
export async function listEventsForIp(
  ip: string,
  limit = 10,
): Promise<SecurityEvent[]> {
  return getOrdered<SecurityEvent>(
    adminDb.collection(EVENTS).where("ip", "==", ip),
    "createdAt",
    "desc",
    limit,
  );
}
