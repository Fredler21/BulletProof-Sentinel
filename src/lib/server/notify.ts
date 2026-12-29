import { getIntegrationSettings } from "@/lib/server/integrations";
import { notifyAlertByEmail } from "@/lib/server/mailer";
import type { AlertItem, SecurityEvent, ThreatSeverity } from "@/lib/types";

/**
 * Outbound alert notifications. The webhook saved on the Integrations page
 * is used first; ALERT_WEBHOOK_URL (with ALERT_WEBHOOK_MIN_SEVERITY,
 * default "high") is the fallback. The payload carries both `text` (Slack)
 * and `content` (Discord) so either works without configuration, plus a
 * structured `alert` object for custom receivers. The email channel in
 * mailer.ts runs from the same hook, side by side with the webhook.
 */

const WEIGHT: Record<ThreatSeverity, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

export interface WebhookTarget {
  url: string;
  minSeverity: ThreatSeverity;
  source: "settings" | "env";
}

function envMinSeverity(): ThreatSeverity {
  const raw = (process.env.ALERT_WEBHOOK_MIN_SEVERITY ?? "high").toLowerCase();
  return raw in WEIGHT ? (raw as ThreatSeverity) : "high";
}

export function envWebhookTarget(): WebhookTarget | null {
  const url = process.env.ALERT_WEBHOOK_URL?.trim();
  if (!url) return null;
  return { url, minSeverity: envMinSeverity(), source: "env" };
}

/** Saved settings first, then the environment. Never throws. */
export async function resolveWebhookTarget(): Promise<WebhookTarget | null> {
  try {
    const settings = await getIntegrationSettings();
    if (settings.webhookEnabled && settings.webhookUrl) {
      return { url: settings.webhookUrl, minSeverity: settings.minSeverity, source: "settings" };
    }
  } catch {
    /* fall through to the environment */
  }
  return envWebhookTarget();
}

export function shouldNotify(
  severity: ThreatSeverity,
  target: WebhookTarget | null,
): boolean {
  if (!target) return false;
  return WEIGHT[severity] >= WEIGHT[target.minSeverity];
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

/** The JSON body a receiver gets; the test button sends the same shape. */
export function buildWebhookPayload(
  alert: AlertItem,
  event: SecurityEvent | null,
): Record<string, unknown> {
  const text = formatAlertText(alert, event);
  return {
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
  };
}

/** Webhook and email leave together; neither waits on the other and neither throws. */
export async function notifyAlert(
  alert: AlertItem,
  event: SecurityEvent | null,
): Promise<void> {
  await Promise.allSettled([deliverWebhook(alert, event), notifyAlertByEmail(alert, event)]);
}

async function deliverWebhook(
  alert: AlertItem,
  event: SecurityEvent | null,
): Promise<void> {
  const target = await resolveWebhookTarget();
  if (!target || !shouldNotify(alert.severity, target)) return;
  try {
    await fetch(target.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(buildWebhookPayload(alert, event)),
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
