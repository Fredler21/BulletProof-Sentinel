import { NextRequest, NextResponse } from "next/server";
import { recordSecurityEvent } from "@/lib/server/events";
import { checkRateLimit } from "@/lib/server/quotaGuard";
import { getRequestIp, getRequestUserAgent } from "@/lib/server/request";

export const runtime = "nodejs";

/**
 * Any web page can make its visitors' browsers send a simple POST here, which
 * would count failures against the visitor's own address. A JSON content type
 * needs a CORS preflight that this route never grants, and the browser's
 * Sec-Fetch-Site and Origin headers name the page that sent the request, so
 * only a same origin JSON beacon counts. Browsers set Sec-Fetch-Site
 * truthfully, so when it is present it decides on its own; the Origin host is
 * compared with Host (or X-Forwarded-Host) only when it is absent, because a
 * proxy that rewrites Host would otherwise refuse the sign in page itself.
 * A client that is not a browser can only ever count failures against its
 * own address.
 */
function isSameOriginJson(req: NextRequest): { ok: true } | { ok: false; status: 403 | 415 } {
  const type = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return { ok: false, status: 415 };
  const site = req.headers.get("sec-fetch-site");
  if (site !== null) {
    return site === "same-origin" || site === "none" ? { ok: true } : { ok: false, status: 403 };
  }
  const origin = req.headers.get("origin");
  if (origin !== null) {
    let originHost: string;
    try {
      originHost = new URL(origin).host;
    } catch {
      return { ok: false, status: 403 };
    }
    const hosts = [req.headers.get("host"), req.headers.get("x-forwarded-host")?.split(",")[0].trim()];
    if (!hosts.includes(originHost)) return { ok: false, status: 403 };
  }
  return { ok: true };
}

/**
 * Beacon from the operator sign in page after a failed password. Firebase Auth
 * runs in the browser, so this is the only way the server hears about it.
 * No auth check (the caller just failed to sign in) and the body is ignored.
 */
export async function POST(req: NextRequest): Promise<Response> {
  const check = isSameOriginJson(req);
  if (!check.ok) {
    return NextResponse.json(
      { error: check.status === 415 ? "unsupported_media_type" : "cross_site" },
      { status: check.status },
    );
  }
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
