import { getIntegrationSettings, SEVERITIES } from "@/lib/server/integrations";
import type { TestDelivery } from "@/lib/server/integrations";
import type { AlertItem, SecurityEvent, ThreatSeverity } from "@/lib/types";

/**
 * Alert email through Resend. Runs from the same hook as the webhook, so an
 * email leaves the moment an alert exists. RESEND_API_KEY turns the channel
 * on; the recipients and the lowest severity live on the Integrations page.
 * Nothing here throws into the caller: alert creation never waits on mail.
 */

export const EMAIL_CAP_PER_HOUR = 60;
const HOUR_MS = 60 * 60 * 1000;
const RESEND_ENDPOINT = "https://api.resend.com/emails";
const DEFAULT_FROM = "Bulletproof Sentinel <alerts@bulletproofsentinel.com>";
const TIMEOUT_MS = 4000;

export interface EmailTarget {
  recipients: string[];
  minSeverity: ThreatSeverity;
}

export interface EmailMessage {
  subject: string;
  text: string;
  html: string;
}

export interface CapSlot {
  send: boolean;
  /** Alerts held back: the running count while held, the carried total on the first send of a new hour. */
  heldBack: number;
}

/**
 * One counter per server instance. Up to the cap sends in any rolling hour,
 * the rest are counted, and the first email of the next hour says how many.
 */
function makeCap() {
  let windowStart = 0;
  let sent = 0;
  let heldBack = 0;
  return {
    take(now: number = Date.now()): CapSlot {
      if (now - windowStart >= HOUR_MS) {
        const carried = heldBack;
        windowStart = now;
        sent = 1;
        heldBack = 0;
        return { send: true, heldBack: carried };
      }
      if (sent < EMAIL_CAP_PER_HOUR) {
        sent++;
        return { send: true, heldBack: 0 };
      }
      heldBack++;
      return { send: false, heldBack };
    },
    reset(): void {
      windowStart = 0;
      sent = 0;
      heldBack = 0;
    },
  };
}

export const emailCap = makeCap();

function severityLabel(s: ThreatSeverity): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function publicBase(): string | null {
  const base = process.env.SENTINEL_PUBLIC_URL?.trim().replace(/\/$/, "");
  return base || null;
}

function heldBackLine(heldBack: number): string | null {
  if (heldBack <= 0) return null;
  const noun = heldBack === 1 ? "alert was" : "alerts were";
  return `${heldBack} ${noun} not emailed in the last hour because the cap of ${EMAIL_CAP_PER_HOUR} was reached. Open the console for the full list.`;
}

/** Subject, plain text and a small HTML body. The same facts as the webhook, plus two links. */
export function buildAlertEmail(
  alert: AlertItem,
  event: SecurityEvent | null,
  heldBack = 0,
): EmailMessage {
  const severity = severityLabel(alert.severity);
  const ip = event?.ip ?? alert.ip ?? null;
  const base = publicBase();
  const alertUrl = base ? `${base}/dashboard/alerts/${alert.id}` : null;
  const investigateUrl = base && ip ? `${base}/dashboard/investigate?ip=${encodeURIComponent(ip)}` : null;
  const when = new Date(alert.createdAt).toISOString();

  const facts: Array<[string, string]> = [["Severity", severity]];
  if (ip) facts.push(["Address", ip]);
  if (event?.route) facts.push(["Touched", event.route]);
  if (event) facts.push(["Type", event.type]);
  facts.push(["When", when]);
  if (event?.userAgent) facts.push(["Browser", event.userAgent]);

  const held = heldBackLine(heldBack);

  const textLines = [alert.title, ""];
  for (const [k, v] of facts) textLines.push(`${k}: ${v}`);
  textLines.push("");
  if (alertUrl) textLines.push(`Open alert: ${alertUrl}`);
  if (investigateUrl) textLines.push(`Investigate address: ${investigateUrl}`);
  if (!alertUrl) textLines.push("Open the Sentinel console to act on it.");
  if (held) textLines.push("", held);

  const rows = facts
    .map(
      ([k, v]) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#6b6b6b;white-space:nowrap">${escapeHtml(k)}</td><td style="padding:4px 0;color:#111;font-family:ui-monospace,Menlo,Consolas,monospace">${escapeHtml(v)}</td></tr>`,
    )
    .join("");
  const button = (href: string, label: string, primary: boolean): string =>
    `<a href="${escapeHtml(href)}" style="display:inline-block;margin:0 8px 8px 0;padding:10px 16px;border-radius:6px;text-decoration:none;font-weight:600;${primary ? "background:#c9a227;color:#111" : "border:1px solid #c9a227;color:#111"}">${label}</a>`;
  const buttons = [
    alertUrl ? button(alertUrl, "Open alert", true) : "",
    investigateUrl ? button(investigateUrl, "Investigate address", false) : "",
  ].join("");

  const html = `<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#f4f4f2;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#111">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#fff;border-radius:10px;overflow:hidden;border:1px solid #e6e3da">
<tr><td style="background:#121212;padding:16px 24px;color:#c9a227;font-size:12px;letter-spacing:.12em;text-transform:uppercase;font-weight:600">Bulletproof Sentinel</td></tr>
<tr><td style="padding:24px">
<p style="margin:0 0 4px;font-size:12px;color:#6b6b6b;text-transform:uppercase;letter-spacing:.08em">${escapeHtml(severity)} alert</p>
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3">${escapeHtml(alert.title)}</h1>
<table role="presentation" cellspacing="0" cellpadding="0" style="font-size:14px;margin:0 0 20px">${rows}</table>
${buttons || `<p style="margin:0 0 16px;font-size:14px">Open the Sentinel console to act on it.</p>`}
${held ? `<p style="margin:16px 0 0;padding:12px;border-radius:6px;background:#fff6d6;font-size:13px">${escapeHtml(held)}</p>` : ""}
</td></tr>
<tr><td style="padding:12px 24px;font-size:12px;color:#8a8a8a;border-top:1px solid #e6e3da">Sent because alert email is on for this console. Turn it off on the Integrations page.</td></tr>
</table></body></html>`;

  return {
    subject: `[Sentinel] ${severity}: ${alert.title}`,
    text: textLines.join("\n"),
    html,
  };
}

/** One POST to Resend. Never throws; the result says what happened. */
export async function sendEmail(
  to: string[],
  message: EmailMessage,
  fetchImpl: typeof fetch = fetch,
): Promise<TestDelivery> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return { ok: false, status: null, error: "RESEND_API_KEY is not set" };
  const from = process.env.ALERT_EMAIL_FROM?.trim() || DEFAULT_FROM;
  try {
    const res = await fetchImpl(RESEND_ENDPOINT, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ from, to, subject: message.subject, text: message.text, html: message.html }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) {
      await res.arrayBuffer().catch(() => undefined);
      return { ok: true, status: res.status, error: null };
    }
    const body = (await res.json().catch(() => ({}))) as { message?: unknown };
    return {
      ok: false,
      status: res.status,
      error: typeof body.message === "string" ? body.message : null,
    };
  } catch (err) {
    return { ok: false, status: null, error: err instanceof Error ? err.message : "Request failed" };
  }
}

/** Saved settings plus the server key. Never throws. */
export async function resolveEmailTarget(): Promise<EmailTarget | null> {
  if (!process.env.RESEND_API_KEY?.trim()) return null;
  try {
    const settings = await getIntegrationSettings();
    if (!settings.emailEnabled || settings.emailRecipients.length === 0) return null;
    return { recipients: settings.emailRecipients, minSeverity: settings.emailMinSeverity };
  } catch {
    return null;
  }
}

export function qualifies(severity: ThreatSeverity, target: EmailTarget): boolean {
  return SEVERITIES.indexOf(severity) >= SEVERITIES.indexOf(target.minSeverity);
}

/** Called from the alert hook. Logs and returns on every failure. */
export async function notifyAlertByEmail(
  alert: AlertItem,
  event: SecurityEvent | null,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  try {
    const target = await resolveEmailTarget();
    if (!target || !qualifies(alert.severity, target)) return;
    const slot = emailCap.take();
    if (!slot.send) {
      // eslint-disable-next-line no-console
      console.warn("[mail] hourly cap reached, alert held", alert.id, slot.heldBack);
      return;
    }
    const delivery = await sendEmail(target.recipients, buildAlertEmail(alert, event, slot.heldBack), fetchImpl);
    if (!delivery.ok) {
      // eslint-disable-next-line no-console
      console.warn("[mail] delivery failed", delivery.status ?? delivery.error);
    }
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn("[mail] delivery failed", err instanceof Error ? err.message : err);
  }
}
