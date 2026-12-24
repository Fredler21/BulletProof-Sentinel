import { NextResponse } from "next/server";
import { getAsset, verifyAssetOwnership } from "@/lib/server/assets";
import { requireSessionUser } from "@/lib/server/session";
import { checkRateLimit } from "@/lib/server/quotaGuard";

export const dynamic = "force-dynamic";

/**
 * Checks the asset's verification token via DNS TXT or the well-known file
 * and marks the asset verified on success. Verified assets get the active
 * sensitive-path probes during scans.
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  let user;
  try {
    user = await requireSessionUser();
  } catch {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  const limit = checkRateLimit("assets:verify", user.uid, 10, 60_000);
  if (!limit.allow) {
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }
  const { id } = await params;
  const asset = await getAsset(id, user.uid);
  if (!asset) {
    return NextResponse.json({ error: "asset_not_found" }, { status: 404 });
  }
  if (asset.verified) {
    return NextResponse.json({ ok: true, via: asset.verifiedVia ?? null, already: true });
  }
  const outcome = await verifyAssetOwnership(asset);
  if (outcome.ok) {
    return NextResponse.json({ ok: true, via: outcome.via });
  }
  return NextResponse.json({ ok: false, error: outcome.reason }, { status: 422 });
}
