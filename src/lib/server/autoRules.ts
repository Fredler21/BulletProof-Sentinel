import type { Transaction } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import {
  activityData,
  activityFrom,
  activityRef,
  isLoopback,
  type IpActivityDoc,
} from "@/lib/server/ipActivity";
import { blockIp, getBlockedIp, type BlockIpInput } from "@/lib/server/blocklist";
import { getDetectionSettings, isAutoBlockEnabled } from "@/lib/server/detectionSettings";
import { failFastOnQuota } from "@/lib/server/quotaGuard";
import type { DetectionSettings, SecurityEvent } from "@/lib/types";

const HONEYPOT_THRESHOLD = 3; // 3 hits in 1h
const HONEYPOT_WINDOW_MS = 60 * 60 * 1000;
const HONEYPOT_BLOCK_HOURS = 24;

const AUTH_FAIL_WINDOW_MS = 15 * 60 * 1000;
const AUTH_FAIL_BLOCK_HOURS = 6;

/** The only event types the counters below move on. */
const COUNTED = new Set(["honeypot.trigger", "honeypot.upload", "auth.login.failure"]);

/**
 * Moves the counters for one event and returns the block to place, if any.
 * Pure: the caller stores the document and places the block.
 */
function countEvent(
  activity: IpActivityDoc,
  event: SecurityEvent,
  ip: string,
  settings: DetectionSettings,
  now: number,
): BlockIpInput | null {
  if (event.type === "honeypot.trigger" || event.type === "honeypot.upload") {
    if (now - activity.honeypotWindowStart > HONEYPOT_WINDOW_MS) {
      activity.honeypotWindowStart = now;
      activity.honeypotCount = 0;
    }
    activity.honeypotCount += 1;
    if (activity.honeypotCount >= HONEYPOT_THRESHOLD) {
      const block: BlockIpInput = {
        ip,
        reason: `Auto-block: ${activity.honeypotCount} honeypot triggers in ${HONEYPOT_WINDOW_MS / 60000}m.`,
        source: "auto.honeypot.flood",
        createdByUid: null,
        ttlHours: HONEYPOT_BLOCK_HOURS,
      };
      activity.honeypotCount = 0;
      activity.honeypotWindowStart = now;
      return block;
    }
  }

  if (event.type === "auth.login.failure") {
    if (now - activity.authFailWindowStart > AUTH_FAIL_WINDOW_MS) {
      activity.authFailWindowStart = now;
      activity.authFailCount = 0;
    }
    activity.authFailCount += 1;
    if (activity.authFailCount >= settings.autoBlockThreshold) {
      const block: BlockIpInput = {
        ip,
        reason: `Auto-block: ${activity.authFailCount} failed logins in ${AUTH_FAIL_WINDOW_MS / 60000}m.`,
        source: "auto.auth.bruteforce",
        createdByUid: null,
        ttlHours: AUTH_FAIL_BLOCK_HOURS,
      };
      activity.authFailCount = 0;
      activity.authFailWindowStart = now;
      return block;
    }
  }
  return null;
}

export async function applyAutoRules(event: SecurityEvent): Promise<void> {
  const ip = event.ip;
  if (!ip) return;
  // A loopback address means the real client IP is unknown (no proxy header
  // trusted). Blocking it would block everyone, so never do it automatically.
  if (isLoopback(ip)) return;
  // Beacons may carry an IP chosen by the caller (metadata.ipSource =
  // "reported"). Never let that value drive an automatic block.
  if (event.metadata?.ipSource === "reported") return;
  // Auto-blocking defers to the saved setting, then to AUTO_BLOCK_ENABLED.
  // When disabled only the cached settings read happens here, to protect
  // quota; the dashboard already shows attacker behaviour from the events.
  const settings = await getDetectionSettings();
  if (!isAutoBlockEnabled(settings)) return;
  if (!COUNTED.has(event.type)) return;

  // Already blocked? skip.
  const existing = await getBlockedIp(ip);
  if (existing && (existing.expiresAt == null || existing.expiresAt > Date.now())) {
    return;
  }

  // Read, count and store in one transaction, so parallel events from one
  // address all count. The block itself is written after the commit. A quota
  // error ends the transaction at once rather than being retried for minutes.
  const block = await adminDb.runTransaction(failFastOnQuota(async (tx: Transaction) => {
    const ref = activityRef(ip);
    const now = Date.now();
    const snap = await tx.get(ref);
    const activity = activityFrom(ip, snap.data() as Partial<IpActivityDoc> | undefined, now);
    const decision = countEvent(activity, event, ip, settings, now);
    tx.set(ref, activityData(activity, now));
    return decision;
  }));
  if (block) await blockIp(block);
}
