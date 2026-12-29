import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetFakeFirebase } from "@/lib/firebase/fake";
import { clearCache } from "@/lib/server/cache";
import {
  canManageIntegrations,
  DEFAULT_INTEGRATION_SETTINGS,
  environmentStatus,
  getIntegrationSettings,
  parseEmailInput,
  parseIntegrationInput,
  parseRecipients,
  saveEmailSettings,
  saveIntegrationSettings,
} from "@/lib/server/integrations";
import { resolveWebhookTarget, shouldNotify } from "@/lib/server/notify";
import { UnsafeUrlError } from "@/lib/server/urlSafety";

const savedEnv = { ...process.env };

beforeEach(() => {
  resetFakeFirebase();
  clearCache();
  delete process.env.ALERT_WEBHOOK_URL;
  delete process.env.ALERT_WEBHOOK_MIN_SEVERITY;
  delete process.env.RESEND_API_KEY;
});

afterEach(() => {
  process.env = { ...savedEnv };
});

describe("parseIntegrationInput", () => {
  it("accepts a clean payload", () => {
    const r = parseIntegrationInput({ webhookUrl: " https://hooks.example/abc ", webhookEnabled: true, minSeverity: "medium" });
    expect(r).toEqual({ ok: true, value: { webhookUrl: "https://hooks.example/abc", webhookEnabled: true, minSeverity: "medium" } });
  });

  it("rejects a bad severity, a non http url and enabling without a url", () => {
    expect(parseIntegrationInput({ minSeverity: "extreme" }).ok).toBe(false);
    expect(parseIntegrationInput({ webhookUrl: "ftp://x" }).ok).toBe(false);
    expect(parseIntegrationInput({ webhookUrl: 42 }).ok).toBe(false);
    expect(parseIntegrationInput({ webhookEnabled: true }).ok).toBe(false);
  });

  it("treats an empty url as unset and defaults severity to high", () => {
    const r = parseIntegrationInput({ webhookUrl: "" });
    expect(r).toEqual({ ok: true, value: { webhookUrl: null, webhookEnabled: false, minSeverity: "high" } });
  });
});

describe("roles", () => {
  it("only administrators manage integrations", () => {
    expect(canManageIntegrations("super-admin")).toBe(true);
    expect(canManageIntegrations("it-admin")).toBe(true);
    expect(canManageIntegrations("security-analyst")).toBe(false);
    expect(canManageIntegrations("viewer")).toBe(false);
  });
});

describe("settings storage", () => {
  it("returns defaults before anything is saved", async () => {
    expect(await getIntegrationSettings()).toEqual(DEFAULT_INTEGRATION_SETTINGS);
  });

  it("refuses private webhook hosts through the SSRF guard", async () => {
    await expect(
      saveIntegrationSettings({ webhookUrl: "http://127.0.0.1:9/hook", webhookEnabled: true, minSeverity: "high" }, "u1"),
    ).rejects.toBeInstanceOf(UnsafeUrlError);
    await expect(
      saveIntegrationSettings({ webhookUrl: "http://169.254.169.254/latest", webhookEnabled: true, minSeverity: "high" }, "u1"),
    ).rejects.toBeInstanceOf(UnsafeUrlError);
  });

  it("saved settings win over the environment and are cached", async () => {
    process.env.ALERT_WEBHOOK_URL = "https://env.example/hook";
    expect((await resolveWebhookTarget())?.source).toBe("env");
    await saveIntegrationSettings({ webhookUrl: "https://example.com/hook", webhookEnabled: true, minSeverity: "critical" }, "u1");
    const target = await resolveWebhookTarget();
    expect(target?.source).toBe("settings");
    expect(target?.url).toBe("https://example.com/hook");
    expect(shouldNotify("high", target)).toBe(false);
    expect(shouldNotify("critical", target)).toBe(true);
    await saveIntegrationSettings({ webhookUrl: "https://example.com/hook", webhookEnabled: false, minSeverity: "low" }, "u1");
    expect((await resolveWebhookTarget())?.source).toBe("env");
  });

  it("nothing is sent when no target exists", () => {
    expect(shouldNotify("critical", null)).toBe(false);
  });
});

describe("environmentStatus", () => {
  it("reports each switch from the environment", () => {
    process.env.OPENAI_API_KEY = "sk-test";
    process.env.HONEYPOT_STEALTH = "true";
    delete process.env.CRON_SECRET;
    const status = Object.fromEntries(environmentStatus().map((s) => [s.key, s.on]));
    expect(status.openai).toBe(true);
    expect(status.stealth).toBe(true);
    expect(status.cron).toBe(false);
  });
});

describe("parseEmailInput", () => {
  it("cleans an address list given as a string or an array", () => {
    const fromString = parseEmailInput({ emailRecipients: " Ops@Example.com,\n ops@example.com ; alice@example.org " });
    expect(fromString).toEqual({ ok: true, value: { emailEnabled: false, emailRecipients: ["ops@example.com", "alice@example.org"], emailMinSeverity: "low" } });
    const fromArray = parseEmailInput({ emailRecipients: ["Bob@Example.com", "bob@example.com"], emailEnabled: true, emailMinSeverity: "high" });
    expect(fromArray).toEqual({ ok: true, value: { emailEnabled: true, emailRecipients: ["bob@example.com"], emailMinSeverity: "high" } });
  });

  it("rejects a malformed address, too many addresses and enabling with none", () => {
    expect(parseEmailInput({ emailRecipients: "not an address" }).ok).toBe(false);
    expect(parseEmailInput({ emailRecipients: "a@b" }).ok).toBe(false);
    expect(parseEmailInput({ emailRecipients: ["a@example.com", "b@example.com", "c@example.com", "d@example.com", "e@example.com", "f@example.com"] }).ok).toBe(false);
    expect(parseEmailInput({ emailEnabled: true }).ok).toBe(false);
    expect(parseEmailInput({ emailRecipients: "a@example.com", emailMinSeverity: "extreme" }).ok).toBe(false);
  });
});

describe("email settings storage", () => {
  it("starts off with no recipients and the low severity", async () => {
    const s = await getIntegrationSettings();
    expect(s.emailEnabled).toBe(false);
    expect(s.emailRecipients).toEqual([]);
    expect(s.emailMinSeverity).toBe("low");
  });

  it("saving one card keeps the other", async () => {
    await saveIntegrationSettings({ webhookUrl: "https://example.com/hook", webhookEnabled: true, minSeverity: "critical" }, "u1");
    const afterEmail = await saveEmailSettings({ emailEnabled: true, emailRecipients: ["ops@example.com"], emailMinSeverity: "medium" }, "u2");
    expect(afterEmail.webhookUrl).toBe("https://example.com/hook");
    expect(afterEmail.webhookEnabled).toBe(true);
    expect(afterEmail.emailRecipients).toEqual(["ops@example.com"]);
    expect(afterEmail.updatedBy).toBe("u2");
    const afterWebhook = await saveIntegrationSettings({ webhookUrl: null, webhookEnabled: false, minSeverity: "high" }, "u1");
    expect(afterWebhook.emailEnabled).toBe(true);
    expect(afterWebhook.emailRecipients).toEqual(["ops@example.com"]);
    expect(afterWebhook.emailMinSeverity).toBe("medium");
    const read = await getIntegrationSettings();
    expect(read.webhookUrl).toBeNull();
    expect(read.emailRecipients).toEqual(["ops@example.com"]);
  });

  it("reports the Resend key in the environment status", () => {
    delete process.env.RESEND_API_KEY;
    expect(environmentStatus().find((s) => s.key === "email")?.on).toBe(false);
    process.env.RESEND_API_KEY = "re_test";
    expect(environmentStatus().find((s) => s.key === "email")?.on).toBe(true);
  });
});

describe("recipient addresses", () => {
  it("accepts plain ASCII addresses only", () => {
    const ok = (v: string) => parseRecipients(v).ok;
    expect(ok("ops+alerts@example.co.uk")).toBe(true);
    expect(ok("first.last@sub.example.org")).toBe(true);
    expect(ok("ops@example.com>")).toBe(false);
    expect(ok("x<evil@example.com>")).toBe(false);
    expect(ok("ops@example.com\u0000")).toBe(false);
    expect(ok("ops@exam ple.com")).toBe(false);
    expect(parseRecipients(["a,b@example.com"]).ok).toBe(false);
  });
});
