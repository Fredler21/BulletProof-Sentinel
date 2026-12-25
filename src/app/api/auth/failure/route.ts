import { NextRequest, NextResponse } from "next/server";
import { recordSecurityEvent } from "@/lib/server/events";
import { checkRateLimit } from "@/lib/server/quotaGuard";
import { getRequestIp, getRequestUserAgent } from "@/lib/server/request";

export const runtime = "nodejs";

/**
 * Beacon from the operator sign in page after a failed password. Firebase Auth
 * runs in the browser, so this is the only way the server hears about it.
 * No auth check (the caller just failed to sign in) and the body is ignored.
 */
export async function POST(req: NextRequest): Promise<Response> {
  const ip = getRequestIp(req);
  const limit = checkRateLimit("auth:failure", ip ?? "unknown", 30, 60_000);
  if (!limit.allow) {
    return NextResponse.json(
      { error: "too_many_attempts" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }
  if (!ip) return NextResponse.json({ ok: false }, { status: 400 });

  await recordSecurityEvent({
    type: "auth.login.failure",
    severity: "medium",
    message: "Sign in failed from the operator sign in page",
    route: "/login",
    ip,
    userAgent: getRequestUserAgent(req),
  });
  return NextResponse.json({ ok: true }, { status: 202 });
}
