import { adminDb } from "@/lib/firebase/admin";
import { cached, invalidate } from "@/lib/server/cache";
import { isStealthMode } from "@/lib/server/honeypotMode";
import { assertPublicHttpUrl } from "@/lib/server/urlSafety";
import type { IntegrationSettings, ThreatSeverity, UserRole } from "@/lib/types";

/**
 * Outbound integrations configured from the console. The webhook saved here
 * wins over ALERT_WEBHOOK_URL; the environment variable stays as a fallback
 * for deployments that never open the settings page.
 */

const COL = "settings";
const DOC = "integrations";
const CACHE_KEY = "settings:integrations";
const CACHE_TTL_MS = 60_000;
const MAX_URL_LENGTH = 500;

export const SEVERITIES: ReadonlyArray<ThreatSeverity> = ["low", "medium", "high", "critical"];

export const DEFAULT_INTEGRATION_SETTINGS: IntegrationSettings = {
  webhookUrl: null,
  webhookEnabled: false,
  minSeverity: "high",
  updatedAt: 0,
  updatedBy: null,
};

/** Only administrators change where alerts are delivered. */
export function canManageIntegrations(role: UserRole): boolean {
  return role === "super-admin" || role === "it-admin";
}

export function parseSeverity(value: unknown): ThreatSeverity | null {
  return typeof value === "string" && (SEVERITIES as string[]).includes(value)
    ? (value as ThreatSeverity)
    : null;
}

export interface IntegrationInput {
  webhookUrl: string | null;
  webhookEnabled: boolean;
  minSeverity: ThreatSeverity;
}

export type ParseResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

/** Shape and format checks only; the network reachability check is async. */
export function parseIntegrationInput(body: unknown): ParseResult<IntegrationInput> {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  let webhookUrl: string | null = null;
  if (b.webhookUrl !== undefined && b.webhookUrl !== null && b.webhookUrl !== "") {
    if (typeof b.webhookUrl !== "string") {
      return { ok: false, error: "The webhook URL must be text." };
    }
    const trimmed = b.webhookUrl.trim();
    if (trimmed.length > MAX_URL_LENGTH) {
      return { ok: false, error: `Keep the webhook URL under ${MAX_URL_LENGTH} characters.` };
    }
    if (!/^https?:\/\//i.test(trimmed)) {
      return { ok: false, error: "The webhook URL must start with https:// or http://." };
    }
    webhookUrl = trimmed;
  }
  const webhookEnabled = b.webhookEnabled === true || b.webhookEnabled === "true";
  if (webhookEnabled && !webhookUrl) {
    return { ok: false, error: "Add a webhook URL before turning delivery on." };
  }
  const minSeverity = b.minSeverity === undefined ? "high" : parseSeverity(b.minSeverity);
  if (!minSeverity) {
    return { ok: false, error: "Minimum severity must be low, medium, high or critical." };
  }
  return { ok: true, value: { webhookUrl, webhookEnabled, minSeverity } };
}

/** Runs the SSRF guard and returns the normalized URL. Throws UnsafeUrlError. */
export async function validateWebhookUrl(url: string): Promise<string> {
  const parsed = await assertPublicHttpUrl(url);
  return parsed.toString();
}

export async function getIntegrationSettings(): Promise<IntegrationSettings> {
  return cached(CACHE_KEY, CACHE_TTL_MS, async () => {
    const snap = await adminDb.collection(COL).doc(DOC).get();
    const data = snap.data() as Partial<IntegrationSettings> | undefined;
    if (!data) return DEFAULT_INTEGRATION_SETTINGS;
    return {
      webhookUrl: typeof data.webhookUrl === "string" ? data.webhookUrl : null,
      webhookEnabled: data.webhookEnabled === true,
      minSeverity: parseSeverity(data.minSeverity) ?? "high",
      updatedAt: typeof data.updatedAt === "number" ? data.updatedAt : 0,
      updatedBy: typeof data.updatedBy === "string" ? data.updatedBy : null,
    };
  });
}

export async function saveIntegrationSettings(
  input: IntegrationInput,
  updatedBy: string,
): Promise<IntegrationSettings> {
  const webhookUrl = input.webhookUrl ? await validateWebhookUrl(input.webhookUrl) : null;
  const settings: IntegrationSettings = {
    webhookUrl,
    webhookEnabled: input.webhookEnabled && !!webhookUrl,
    minSeverity: input.minSeverity,
    updatedAt: Date.now(),
    updatedBy,
  };
  await adminDb.collection(COL).doc(DOC).set(settings);
  invalidate(CACHE_KEY);
  return settings;
}

export interface EnvironmentStatus {
  key: string;
  label: string;
  on: boolean;
  detail: string;
}

/** Read-only view of what the deployment has configured through env vars. */
export function environmentStatus(): EnvironmentStatus[] {
  const has = (name: string): boolean => !!process.env[name]?.trim();
  return [
    {
      key: "openai",
      label: "AI copilot",
      on: has("OPENAI_API_KEY"),
      detail: has("OPENAI_API_KEY") ? "OpenAI key present" : "Offline mode, no OPENAI_API_KEY",
    },
    {
      key: "cron",
      label: "Scheduled scans",
      on: has("CRON_SECRET"),
      detail: has("CRON_SECRET") ? "Daily cron protected by CRON_SECRET" : "CRON_SECRET not set",
    },
    {
      key: "stealth",
      label: "Honeypot stealth",
      on: isStealthMode(),
      detail: isStealthMode() ? "Decoys look like real servers" : "Playful mode, decoys announce themselves",
    },
    {
      key: "autoblock",
      label: "Auto block",
      on: (process.env.AUTO_BLOCK_ENABLED ?? "").toLowerCase() === "true",
      detail: "Saved setting wins over AUTO_BLOCK_ENABLED when set",
    },
    {
      key: "envWebhook",
      label: "Fallback webhook",
      on: has("ALERT_WEBHOOK_URL"),
      detail: has("ALERT_WEBHOOK_URL") ? "ALERT_WEBHOOK_URL is set" : "No ALERT_WEBHOOK_URL in the environment",
    },
  ];
}

export interface TestDelivery {
  ok: boolean;
  status: number | null;
  error: string | null;
}

/** Sends a sample alert and reports what the receiver answered. */
export async function sendTestWebhook(url: string, payload: unknown): Promise<TestDelivery> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    await res.arrayBuffer().catch(() => undefined);
    return { ok: res.ok, status: res.status, error: null };
  } catch (err) {
    return {
      ok: false,
      status: null,
      error: err instanceof Error ? err.message : "Request failed",
    };
  }
}
