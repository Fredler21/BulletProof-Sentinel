import { NextRequest, NextResponse } from "next/server";
import { investigateIp, normalizeIp } from "@/lib/server/investigate";
import { checkRateLimit } from "@/lib/server/quotaGuard";
import { requireSessionUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(req: NextRequest): Promise<Response> {
  let user;
  try {
    user = await requireSessionUser();
  } catch {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  const ip = normalizeIp(req.nextUrl.searchParams.get("ip"));
  if (!ip) {
    return NextResponse.json(
      { error: "invalid_ip", message: "That is not a valid IPv4 or IPv6 address." },
      { status: 400 },
    );
  }
  // Each dossier can trigger a geo lookup and a reverse DNS query.
  const limit = checkRateLimit("investigate", user.uid, 30, 60_000);
  if (!limit.allow) {
    return NextResponse.json(
      { error: "rate_limited", message: "Too many lookups, try again in a minute." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }
  const dossier = await investigateIp(ip);
  return NextResponse.json({ dossier });
}
