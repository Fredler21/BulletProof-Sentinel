import { NextRequest, NextResponse } from "next/server";
import { createAsset, listAssets } from "@/lib/server/assets";
import { requireSessionUser } from "@/lib/server/session";
import { checkRateLimit } from "@/lib/server/quotaGuard";
import { UnsafeUrlError } from "@/lib/server/urlSafety";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    const user = await requireSessionUser();
    const assets = await listAssets(user.uid);
    return NextResponse.json({ assets });
  } catch {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
}

export async function POST(req: NextRequest): Promise<Response> {
  let user;
  try {
    user = await requireSessionUser();
  } catch {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  const limit = checkRateLimit("assets:create", user.uid, 20, 60_000);
  if (!limit.allow) {
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }
  let body: { name?: unknown; url?: unknown };
  try {
    body = (await req.json()) as { name?: unknown; url?: unknown };
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  if (typeof body.url !== "string" || !body.url.trim()) {
    return NextResponse.json({ error: "missing_url" }, { status: 400 });
  }
  try {
    const asset = await createAsset({
      ownerUid: user.uid,
      name: typeof body.name === "string" ? body.name : "",
      url: body.url,
    });
    return NextResponse.json({ asset }, { status: 201 });
  } catch (err) {
    if (err instanceof UnsafeUrlError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    // eslint-disable-next-line no-console
    console.error("[assets] create failed", err);
    return NextResponse.json({ error: "Could not create asset" }, { status: 500 });
  }
}
