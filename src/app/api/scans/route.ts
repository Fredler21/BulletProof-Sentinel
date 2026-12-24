import { NextRequest, NextResponse } from "next/server";
import { getAsset } from "@/lib/server/assets";
import { listRecentScans } from "@/lib/server/scanner";
import { scanAndRecord } from "@/lib/server/scanRunner";
import { requireSessionUser } from "@/lib/server/session";
import { checkRateLimit } from "@/lib/server/quotaGuard";
import { UnsafeUrlError } from "@/lib/server/urlSafety";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(): Promise<Response> {
  let user;
  try {
    user = await requireSessionUser();
  } catch {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  const scans = await listRecentScans(user.uid, 50);
  return NextResponse.json({ scans });
}

export async function POST(req: NextRequest): Promise<Response> {
  let user;
  try {
    user = await requireSessionUser();
  } catch {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  // Each scan makes up to seven outbound requests; cap it per user.
  const limit = checkRateLimit("scans", user.uid, 10, 60_000);
  if (!limit.allow) {
    return NextResponse.json(
      { error: "rate_limited", message: "Too many scans, try again in a minute." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }
  const body = (await req.json().catch(() => ({}))) as { assetId?: unknown };
  if (typeof body.assetId !== "string" || !body.assetId) {
    return NextResponse.json({ error: "missing_asset_id" }, { status: 400 });
  }
  const asset = await getAsset(body.assetId, user.uid);
  if (!asset) {
    return NextResponse.json({ error: "asset_not_found" }, { status: 404 });
  }
  try {
    const result = await scanAndRecord(asset);
    return NextResponse.json({ scan: result });
  } catch (err) {
    if (err instanceof UnsafeUrlError) {
      return NextResponse.json(
        { error: "unsafe_url", message: err.message },
        { status: 400 },
      );
    }
    // eslint-disable-next-line no-console
    console.error("[scans] scan failed", err);
    return NextResponse.json({ error: "scan_failed" }, { status: 500 });
  }
}
