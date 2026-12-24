import { NextRequest, NextResponse } from "next/server";
import {
  canManageIntegrations,
  getIntegrationSettings,
  sendTestWebhook,
  validateWebhookUrl,
} from "@/lib/server/integrations";
import { buildWebhookPayload } from "@/lib/server/notify";
import { checkRateLimit } from "@/lib/server/quotaGuard";
import { requireRoleWithUser, roleGateStatus } from "@/lib/server/roles";
import { UnsafeUrlError } from "@/lib/server/urlSafety";
import type { AlertItem, SecurityEvent } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

function samplePayload(): Record<string, unknown> {
  const now = Date.now();
  const alert: AlertItem = {
    id: "test-alert",
    title: "Test alert from Bulletproof Sentinel",
    severity: "high",
    source: "system",
    createdAt: now,
    acknowledged: false,
    eventId: "test-event",
    status: "open",
  };
  const event: SecurityEvent = {
    id: "test-event",
    type: "system",
    severity: "high",
    ip: "203.0.113.10",
    userAgent: "Sentinel integrations test",
    route: "/dashboard/integrations",
    message: "This is a test delivery. Nothing happened.",
    metadata: { test: true },
    createdAt: now,
    ownerUid: null,
  };
  return { ...buildWebhookPayload(alert, event), test: true };
}

export async function POST(req: NextRequest): Promise<Response> {
  let uid: string;
  try {
    const { user, role } = await requireRoleWithUser("viewer");
    if (!canManageIntegrations(role.role)) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    uid = user.uid;
  } catch (err) {
    const status = roleGateStatus(err);
    return NextResponse.json(
      { error: status === 403 ? "forbidden" : "unauthenticated" },
      { status },
    );
  }
  const limit = checkRateLimit("integrations:test", uid, 5, 60_000);
  if (!limit.allow) {
    return NextResponse.json(
      { error: "rate_limited", message: "Give the receiver a minute before the next test." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }
  const body = (await req.json().catch(() => ({}))) as { url?: unknown };
  let url: string | null = null;
  try {
    if (typeof body.url === "string" && body.url.trim()) {
      url = await validateWebhookUrl(body.url.trim());
    } else {
      url = (await getIntegrationSettings()).webhookUrl;
    }
  } catch (err) {
    if (err instanceof UnsafeUrlError) {
      return NextResponse.json({ error: "unsafe_url", message: err.message }, { status: 400 });
    }
    throw err;
  }
  if (!url) {
    return NextResponse.json(
      { error: "missing_url", message: "Save a webhook URL first, or pass one to test." },
      { status: 400 },
    );
  }
  const delivery = await sendTestWebhook(url, samplePayload());
  return NextResponse.json({ delivery });
}
