import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetFakeFirebase } from "@/lib/firebase/fake";
import { clearCache } from "@/lib/server/cache";
import {
  canManageIntegrations,
  DEFAULT_INTEGRATION_SETTINGS,
  environmentStatus,
  getIntegrationSettings,
  parseIntegrationInput,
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
