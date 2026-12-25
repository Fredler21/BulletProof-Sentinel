import { isLoopback, loadActivity, saveActivity, type IpActivityDoc } from "@/lib/server/ipActivity";
import { blockIp, getBlockedIp } from "@/lib/server/blocklist";
import type { SecurityEvent } from "@/lib/types";

const HONEYPOT_THRESHOLD = 3; // 3 hits in 1h
const HONEYPOT_WINDOW_MS = 60 * 60 * 1000;
const HONEYPOT_BLOCK_HOURS = 24;

const AUTH_FAIL_THRESHOLD = 8; // 8 failures in 15 minutes
const AUTH_FAIL_WINDOW_MS = 15 * 60 * 1000;
const AUTH_FAIL_BLOCK_HOURS = 6;

export async function applyAutoRules(event: SecurityEvent, preloaded?: IpActivityDoc): Promise<void> {
  if (!event.ip) return;
  // A loopback address means the real client IP is unknown (no proxy header
  // trusted). Blocking it would block everyone, so never do it automatically.
  if (isLoopback(event.ip)) return;
  // Beacons may carry an IP chosen by the caller (metadata.ipSource =
  // "reported"). Never let that value drive an automatic block.
  if (event.metadata?.ipSource === "reported") return;
  // Auto-blocking is OFF by default. Set AUTO_BLOCK_ENABLED=true to re-enable.
  // When disabled we skip ALL Firestore reads/writes here to protect quota —
  // the dashboard already shows attacker behaviour from the events themselves.
  const autoBlockEnabled =
    (process.env.AUTO_BLOCK_ENABLED ?? "").toLowerCase() === "true";
  if (!autoBlockEnabled) return;

  // Already blocked? skip.
  const existing = await getBlockedIp(event.ip);
  if (existing && (existing.expiresAt == null || existing.expiresAt > Date.now())) {
    return;
  }

  const activity = preloaded ?? (await loadActivity(event.ip));
  const now = Date.now();
  let mutated = false;

  if (event.type === "honeypot.trigger" || event.type === "honeypot.upload") {
    if (now - activity.honeypotWindowStart > HONEYPOT_WINDOW_MS) {
      activity.honeypotWindowStart = now;
      activity.honeypotCount = 0;
    }
    activity.honeypotCount += 1;
    mutated = true;
    if (autoBlockEnabled && activity.honeypotCount >= HONEYPOT_THRESHOLD) {
      await blockIp({
        ip: event.ip,
        reason: `Auto-block: ${activity.honeypotCount} honeypot triggers in ${HONEYPOT_WINDOW_MS / 60000}m.`,
        source: "auto.honeypot.flood",
        createdByUid: null,
        ttlHours: HONEYPOT_BLOCK_HOURS,
      });
      activity.honeypotCount = 0;
      activity.honeypotWindowStart = now;
    }
  }

  if (event.type === "auth.login.failure") {
    if (now - activity.authFailWindowStart > AUTH_FAIL_WINDOW_MS) {
      activity.authFailWindowStart = now;
      activity.authFailCount = 0;
    }
    activity.authFailCount += 1;
    mutated = true;
    if (autoBlockEnabled && activity.authFailCount >= AUTH_FAIL_THRESHOLD) {
      await blockIp({
        ip: event.ip,
        reason: `Auto-block: ${activity.authFailCount} failed logins in ${AUTH_FAIL_WINDOW_MS / 60000}m.`,
        source: "auto.auth.bruteforce",
        createdByUid: null,
        ttlHours: AUTH_FAIL_BLOCK_HOURS,
      });
      activity.authFailCount = 0;
      activity.authFailWindowStart = now;
    }
  }

  if (mutated) await saveActivity(activity);
}
