import { after } from "next/server";
import { getIntegrationSettings, SEVERITIES } from "@/lib/server/integrations";
import type { TestDelivery } from "@/lib/server/integrations";
import type { AlertItem, SecurityEvent, ThreatSeverity } from "@/lib/types";

/**
 * Alert email through Resend. Scheduled from the same hook as the webhook, so
 * an email leaves right after the alert exists, once the response has gone
 * out. RESEND_API_KEY turns the channel on; the recipients and the lowest
 * severity live on the Integrations page. Nothing here throws into the
 * caller: alert creation never waits on mail.
 */

export const EMAIL_CAP_PER_HOUR = 60;
const HOUR_MS = 60 * 60 * 1000;
const RESEND_ENDPOINT = "https://api.resend.com/emails";
const DEFAULT_FROM = "Bulletproof Sentinel <alerts@bulletproofsentinel.com>";
const TIMEOUT_MS = 4000;
const SUBJECT_MAX = 150;
const TITLE_MAX = 200;
const AGENT_MAX = 200;
const ROUTE_MAX = 300;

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
  /** Held alerts: the running count while held, the carried total on a send that follows held ones. */
  heldBack: number;
}

/**
 * One counter per server instance, in fixed hour windows. Up to the cap
 * sends in a window, the rest are counted, and the next email that does go
 * out says how many were held. A failed send gives its carried count back.
 */
function makeCap() {
  let windowStart = 0;
  let sent = 0;
  let heldBack = 0;
  let carried = 0;
  return {
    take(now: number = Date.now()): CapSlot {
      if (now - windowStart >= HOUR_MS) {
        carried += heldBack;
        heldBack = 0;
        windowStart = now;
        sent = 0;
      }
      if (sent < EMAIL_CAP_PER_HOUR) {
        sent++;
        const report = carried;
        carried = 0;
        return { send: true, heldBack: report };
      }
      heldBack++;
      return { send: false, heldBack };
    },
    /** The send that was meant to report these failed; report them next time. */
    restore(count: number): void {
      carried += count;
    },
    reset(): void {
      windowStart = 0;
      sent = 0;
      heldBack = 0;
      carried = 0;
    },
  };
}

export const emailCap = makeCap();

function severityLabel(s: ThreatSeverity): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** One line of attacker supplied text: no control characters, no run on length. */
function cleanLine(value: string, max: number): string {
  return value
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, max);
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
  return `${heldBack} ${noun} not emailed because the hourly cap of ${EMAIL_CAP_PER_HOUR} was reached. Open the console for the full list.`;
}

/** Subject, plain text and a small HTML body. The same facts as the webhook, plus two links. */
export function buildAlertEmail(
  alert: AlertItem,
  event: SecurityEvent | null,
  heldBack = 0,
): EmailMessage {
  const severity = severityLabel(alert.severity);
  const title = cleanLine(alert.title, TITLE_MAX) || "Alert";
  const ip = event?.ip ?? alert.ip ?? null;
  const route = event?.route ? cleanLine(event.route, ROUTE_MAX) : null;
  const agent = event?.userAgent ? cleanLine(event.userAgent, AGENT_MAX) : null;
  const base = publicBase();
  const alertUrl = base ? `${base}/dashboard/alerts/${encodeURIComponent(alert.id)}` : null;
  const investigateUrl =
    base && ip ? `${base}/dashboard/investigate?ip=${encodeURIComponent(ip)}` : null;
  const when = new Date(alert.createdAt).toISOString();

  const facts: Array<[string, string]> = [["Severity", severity]];
  if (ip) facts.push(["Address", ip]);
  if (route) facts.push(["Touched", route]);
  if (event) facts.push(["Type", event.type]);
  facts.push(["When", when]);
  if (agent) facts.push(["Browser", agent]);

  const held = heldBackLine(heldBack);

  const textLines: string[] = [];
  if (held) textLines.push(held, "");
  textLines.push(title, "");
  for (const [k, v] of facts) textLines.push(`${k}: ${v}`);
  textLines.push("");
  if (alertUrl) textLines.push(`Open alert: ${alertUrl}`);
  if (investigateUrl) textLines.push(`Investigate address: ${investigateUrl}`);
  if (!alertUrl) textLines.push("Open the Sentinel console to act on it.");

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
${held ? `<p style="margin:0 0 16px;padding:12px;border-radius:6px;background:#fff6d6;font-size:13px">${escapeHtml(held)}</p>` : ""}
<p style="margin:0 0 4px;font-size:12px;color:#6b6b6b;text-transform:uppercase;letter-spacing:.08em">${escapeHtml(severity)} alert</p>
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3">${escapeHtml(title)}</h1>
<table role="presentation" cellspacing="0" cellpadding="0" style="font-size:14px;margin:0 0 20px">${rows}</table>
${buttons || `<p style="margin:0 0 16px;font-size:14px">Open the Sentinel console to act on it.</p>`}
</td></tr>
<tr><td style="padding:12px 24px;font-size:12px;color:#8a8a8a;border-top:1px solid #e6e3da">Sent because alert email is on for this console. Turn it off on the Integrations page.</td></tr>
</table></body></html>`;

  return {
    subject: cleanLine(`[Sentinel] ${severity}: ${title}`, SUBJECT_MAX),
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

/** The send itself. Logs and returns on every failure. */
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
      emailCap.restore(slot.heldBack);
      // eslint-disable-next-line no-console
      console.warn("[mail] delivery failed", delivery.status ?? delivery.error);
    }
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn("[mail] delivery failed", err instanceof Error ? err.message : err);
  }
}

/**
 * Called from the alert hook. The email goes out once the response has been
 * sent, so a honeypot answer and the auto block after it never wait on
 * Resend. `after` keeps a serverless instance alive until the send is done;
 * outside a request (unit tests, scripts) it throws and the send just runs.
 */
export function scheduleAlertEmail(alert: AlertItem, event: SecurityEvent | null): void {
  try {
    after(() => notifyAlertByEmail(alert, event));
  } catch {
    void notifyAlertByEmail(alert, event);
  }
}
