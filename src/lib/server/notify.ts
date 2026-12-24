import type { AlertItem, SecurityEvent, ThreatSeverity } from "@/lib/types";

/**
 * Outbound alert notifications. Set ALERT_WEBHOOK_URL to a Slack incoming
 * webhook, a Discord webhook, or any endpoint that accepts JSON. The payload
 * carries both `text` (Slack) and `content` (Discord) so either works without
 * configuration, plus a structured `alert` object for custom receivers.
 *
 * ALERT_WEBHOOK_MIN_SEVERITY (default "high") filters what gets sent.
 */

const WEIGHT: Record<ThreatSeverity, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

function minSeverity(): ThreatSeverity {
  const raw = (process.env.ALERT_WEBHOOK_MIN_SEVERITY ?? "high").toLowerCase();
  return raw in WEIGHT ? (raw as ThreatSeverity) : "high";
}

export function shouldNotify(severity: ThreatSeverity): boolean {
  if (!process.env.ALERT_WEBHOOK_URL) return false;
  return WEIGHT[severity] >= WEIGHT[minSeverity()];
}

export function formatAlertText(
  alert: AlertItem,
  event: SecurityEvent | null,
): string {
  const lines = [`[${alert.severity.toUpperCase()}] ${alert.title}`];
  if (event) {
    lines.push(
      `IP: ${event.ip ?? "n/a"} · Route: ${event.route ?? "n/a"} · Type: ${event.type}`,
    );
    lines.push(`At: ${new Date(event.createdAt).toISOString()}`);
  }
  const base = process.env.SENTINEL_PUBLIC_URL?.replace(/\/$/, "");
  if (base) lines.push(`${base}/dashboard/alerts/${alert.id}`);
  return lines.join("\n");
}

export async function notifyAlert(
  alert: AlertItem,
  event: SecurityEvent | null,
): Promise<void> {
  const url = process.env.ALERT_WEBHOOK_URL;
  if (!url || !shouldNotify(alert.severity)) return;
  const text = formatAlertText(alert, event);
  try {
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        text,
        content: text,
        username: "Bulletproof Sentinel",
        alert: {
          id: alert.id,
          title: alert.title,
          severity: alert.severity,
          source: alert.source,
          createdAt: alert.createdAt,
          ip: event?.ip ?? null,
          route: event?.route ?? null,
        },
      }),
      signal: AbortSignal.timeout(4000),
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn(
      "[notify] webhook delivery failed",
      err instanceof Error ? err.message : err,
    );
  }
}
