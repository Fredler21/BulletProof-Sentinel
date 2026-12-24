import { NextRequest, NextResponse } from "next/server";
import { requireRoleWithUser, roleGateStatus } from "@/lib/server/roles";
import { requireSessionUser } from "@/lib/server/session";
import { checkRateLimit } from "@/lib/server/quotaGuard";
import {
  createTripwire,
  listTripwiresForUser,
  parseTripwireInput,
  tripwireUrl,
} from "@/lib/server/tripwires";

export const dynamic = "force-dynamic";

/** Where a web link token lives: the public URL if set, else this origin. */
function publicBaseUrl(req: NextRequest): string {
  const configured = process.env.SENTINEL_PUBLIC_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  const proto = req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
  return `${proto}://${host}`;
}

export async function GET(): Promise<Response> {
  let user;
  try {
    user = await requireSessionUser();
  } catch {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  const tripwires = await listTripwiresForUser(user.uid);
  return NextResponse.json({ tripwires });
}

export async function POST(req: NextRequest): Promise<Response> {
  // Planting a decoy is a defensive write; viewers stay read-only.
  let user;
  try {
    ({ user } = await requireRoleWithUser("it-admin"));
  } catch (err) {
    const status = roleGateStatus(err);
    return NextResponse.json(
      { error: status === 403 ? "forbidden" : "unauthenticated" },
      { status },
    );
  }
  const limit = checkRateLimit("tripwires:create", user.uid, 20, 60_000);
  if (!limit.allow) {
    return NextResponse.json(
      { error: "rate_limited", message: "Too many tripwires at once, try again in a minute." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }
  const body = await req.json().catch(() => ({}));
  const parsed = parseTripwireInput(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: "invalid_input", message: parsed.error }, { status: 400 });
  }
  try {
    const { tripwire, token } = await createTripwire({ ownerUid: user.uid, ...parsed.value });
    return NextResponse.json(
      {
        tripwire,
        token,
        url: tripwire.kind === "url" ? tripwireUrl(publicBaseUrl(req), token) : null,
      },
      { status: 201 },
    );
  } catch (err) {
    if (err instanceof Error && err.message === "TRIPWIRE_LIMIT") {
      return NextResponse.json(
        { error: "limit_reached", message: "You have reached the tripwire limit. Delete one you no longer need." },
        { status: 409 },
      );
    }
    // eslint-disable-next-line no-console
    console.error("[tripwires] create failed", err);
    return NextResponse.json({ error: "create_failed" }, { status: 500 });
  }
}
