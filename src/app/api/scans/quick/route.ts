import { NextRequest, NextResponse } from "next/server";
import { runPassiveChecks } from "@/lib/server/scanner";
import { requireSessionUser } from "@/lib/server/session";
import { checkRateLimit } from "@/lib/server/quotaGuard";
import { assertPublicHttpUrl, UnsafeUrlError } from "@/lib/server/urlSafety";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * One-off passive check of any public URL: headers, cookies, CORS, version
 * disclosure and the TLS certificate. Nothing is stored and no sensitive
 * paths are probed, so it needs no asset and no ownership proof.
 */
export async function POST(req: NextRequest): Promise<Response> {
  let user;
  try {
    user = await requireSessionUser();
  } catch {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  const limit = checkRateLimit("scans:quick", user.uid, 10, 60_000);
  if (!limit.allow) {
    return NextResponse.json(
      { error: "rate_limited", message: "Too many checks, try again in a minute." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }
  const body = (await req.json().catch(() => ({}))) as { url?: unknown };
  if (typeof body.url !== "string" || !body.url.trim()) {
    return NextResponse.json(
      { error: "missing_url", message: "Enter a URL to check." },
      { status: 400 },
    );
  }
  try {
    const url = await assertPublicHttpUrl(body.url);
    const check = await runPassiveChecks(url);
    return NextResponse.json({ check });
  } catch (err) {
    if (err instanceof UnsafeUrlError) {
      return NextResponse.json({ error: "unsafe_url", message: err.message }, { status: 400 });
    }
    // eslint-disable-next-line no-console
    console.error("[scans/quick] failed", err);
    return NextResponse.json({ error: "check_failed" }, { status: 500 });
  }
}
