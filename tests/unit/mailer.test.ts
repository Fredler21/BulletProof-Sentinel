import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetFakeFirebase } from "@/lib/firebase/fake";
import { clearCache } from "@/lib/server/cache";
import { saveEmailSettings } from "@/lib/server/integrations";
import {
  EMAIL_CAP_PER_HOUR,
  buildAlertEmail,
  emailCap,
  notifyAlertByEmail,
  resolveEmailTarget,
  sendEmail,
} from "@/lib/server/mailer";
import type { AlertItem, SecurityEvent } from "@/lib/types";

const savedEnv = { ...process.env };
// The two dash characters the copy rule forbids, written as escapes so this file holds none itself.
const DASHES = new RegExp("[" + String.fromCharCode(0x2013, 0x2014) + "]");

const alert: AlertItem = {
  id: "al_1",
  title: "Brute force against /wp-login.php from 203.0.113.77",
  severity: "high",
  source: "detection.bruteforce",
  createdAt: 1_767_000_000_000,
  acknowledged: false,
  eventId: "ev_1",
  status: "open",
};

const event: SecurityEvent = {
  id: "ev_1",
  type: "honeypot.credentials",
  severity: "high",
  ip: "203.0.113.77",
  userAgent: "python-requests/2.31",
  route: "/api/honeypot/wp-login",
  message: "Credential attempt",
  metadata: {},
  createdAt: 1_767_000_000_000,
  ownerUid: null,
};

function fakeFetch(status: number, body: unknown = { id: "em_1" }) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
}

beforeEach(() => {
  resetFakeFirebase();
  clearCache();
  emailCap.reset();
  process.env.RESEND_API_KEY = "re_test";
  process.env.SENTINEL_PUBLIC_URL = "https://sentinel.example";
  delete process.env.ALERT_EMAIL_FROM;
});

afterEach(() => {
  process.env = { ...savedEnv };
  vi.restoreAllMocks();
});

describe("buildAlertEmail", () => {
  it("writes a subject with the severity and a body with the facts and the links", () => {
    const m = buildAlertEmail(alert, event);
    expect(m.subject).toBe("[Sentinel] High: Brute force against /wp-login.php from 203.0.113.77");
    expect(m.text).toContain("Severity: High");
    expect(m.text).toContain("Address: 203.0.113.77");
    expect(m.text).toContain("Touched: /api/honeypot/wp-login");
    expect(m.text).toContain("Type: honeypot.credentials");
    expect(m.text).toContain("https://sentinel.example/dashboard/alerts/al_1");
    expect(m.text).toContain("https://sentinel.example/dashboard/investigate?ip=203.0.113.77");
    expect(m.html).toContain("Open alert");
    expect(m.html).toContain("Investigate address");
  });

  it("uses no dashes and copes with a missing event and a missing public url", () => {
    delete process.env.SENTINEL_PUBLIC_URL;
    const m = buildAlertEmail({ ...alert, severity: "critical" }, null);
    expect(m.subject).toContain("Critical:");
    expect(m.text).not.toMatch(DASHES);
    expect(m.html).not.toMatch(DASHES);
    expect(m.text).not.toContain("undefined");
    expect(m.text).not.toContain("/dashboard/alerts/");
  });

  it("says how many alerts were held back when the cap tripped", () => {
    const m = buildAlertEmail(alert, event, 7);
    expect(m.text).toContain("7 alerts were not emailed in the last hour");
    expect(m.html).toContain("7 alerts were not emailed");
  });
});

describe("sendEmail", () => {
  it("posts to Resend with the key and reports the id", async () => {
    const f = fakeFetch(200, { id: "em_42" });
    const d = await sendEmail(["ops@example.com"], { subject: "s", text: "t", html: "<p>t</p>" }, f);
    expect(d).toEqual({ ok: true, status: 200, error: null });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer re_test");
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.to).toEqual(["ops@example.com"]);
    expect(body.from).toBe("Bulletproof Sentinel <alerts@bulletproofsentinel.com>");
    expect(body.subject).toBe("s");
  });

  it("honours ALERT_EMAIL_FROM and reports a refusal or a network failure", async () => {
    process.env.ALERT_EMAIL_FROM = "Ops <ops@example.org>";
    const refused = fakeFetch(429, { message: "slow down" });
    const d1 = await sendEmail(["ops@example.com"], { subject: "s", text: "t", html: "t" }, refused);
    expect(d1.ok).toBe(false);
    expect(d1.status).toBe(429);
    expect(JSON.parse(String((refused.mock.calls[0] as unknown as [string, RequestInit])[1].body)).from).toBe("Ops <ops@example.org>");
    const broken = vi.fn(async () => { throw new Error("socket hang up"); });
    const d2 = await sendEmail(["ops@example.com"], { subject: "s", text: "t", html: "t" }, broken);
    expect(d2).toEqual({ ok: false, status: null, error: "socket hang up" });
  });

  it("refuses to send without a key", async () => {
    delete process.env.RESEND_API_KEY;
    const f = fakeFetch(200);
    const d = await sendEmail(["ops@example.com"], { subject: "s", text: "t", html: "t" }, f);
    expect(d.ok).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("emailCap", () => {
  it("allows the cap per hour, holds the rest and reports them in the next hour", () => {
    const t0 = 1_767_000_000_000;
    for (let i = 0; i < EMAIL_CAP_PER_HOUR; i++) {
      expect(emailCap.take(t0 + i)).toEqual({ send: true, heldBack: 0 });
    }
    expect(emailCap.take(t0 + 1000)).toEqual({ send: false, heldBack: 1 });
    expect(emailCap.take(t0 + 2000)).toEqual({ send: false, heldBack: 2 });
    expect(emailCap.take(t0 + 3_600_001)).toEqual({ send: true, heldBack: 2 });
    expect(emailCap.take(t0 + 3_600_002)).toEqual({ send: true, heldBack: 0 });
  });
});

describe("resolveEmailTarget and notifyAlertByEmail", () => {
  it("is null until email is on, has recipients and the server has a key", async () => {
    expect(await resolveEmailTarget()).toBeNull();
    await saveEmailSettings({ emailEnabled: true, emailRecipients: ["ops@example.com"], emailMinSeverity: "medium" }, "u1");
    expect(await resolveEmailTarget()).toEqual({ recipients: ["ops@example.com"], minSeverity: "medium" });
    delete process.env.RESEND_API_KEY;
    expect(await resolveEmailTarget()).toBeNull();
  });

  it("sends when the severity qualifies and never throws when Resend fails", async () => {
    await saveEmailSettings({ emailEnabled: true, emailRecipients: ["ops@example.com", "bob@example.com"], emailMinSeverity: "high" }, "u1");
    const ok = fakeFetch(200);
    await notifyAlertByEmail({ ...alert, severity: "medium" }, event, ok);
    expect(ok).not.toHaveBeenCalled();
    await notifyAlertByEmail(alert, event, ok);
    expect(ok).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String((ok.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as Record<string, unknown>;
    expect(body.to).toEqual(["ops@example.com", "bob@example.com"]);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const broken = vi.fn(async () => { throw new Error("down"); });
    await expect(notifyAlertByEmail(alert, event, broken)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });
});
