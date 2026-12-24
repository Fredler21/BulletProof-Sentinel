import { NextRequest, NextResponse } from "next/server";
import { isIP } from "node:net";
import { blockIp, listBlockedIps } from "@/lib/server/blocklist";
import { requireSessionUser } from "@/lib/server/session";
import { requireRoleWithUser, roleGateStatus } from "@/lib/server/roles";

export const dynamic = "force-dynamic";

const MAX_TTL_HOURS = 24 * 365;

export async function GET(): Promise<Response> {
  try {
    await requireSessionUser();
  } catch {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  const blocks = await listBlockedIps();
  return NextResponse.json({ blocks });
}

export async function POST(req: NextRequest): Promise<Response> {
  // Blocking an IP is a defensive action — viewers are read-only.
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
  const body = (await req.json().catch(() => ({}))) as {
    ip?: unknown;
    reason?: unknown;
    ttlHours?: unknown;
  };
  const ip = typeof body.ip === "string" ? body.ip.trim() : "";
  if (!ip) {
    return NextResponse.json({ error: "missing_ip" }, { status: 400 });
  }
  if (!isIP(ip)) {
    return NextResponse.json(
      { error: "invalid_ip", message: "Enter a valid IPv4 or IPv6 address." },
      { status: 400 },
    );
  }
  let ttlHours: number | null = null;
  if (body.ttlHours !== undefined && body.ttlHours !== null) {
    const n = Number(body.ttlHours);
    if (!Number.isFinite(n) || n <= 0 || n > MAX_TTL_HOURS) {
      return NextResponse.json({ error: "invalid_ttl" }, { status: 400 });
    }
    ttlHours = n;
  }
  const reason =
    typeof body.reason === "string" && body.reason.trim()
      ? body.reason.trim().slice(0, 300)
      : "Manual block";
  const block = await blockIp({
    ip,
    reason,
    source: "manual",
    createdByUid: user.uid,
    ttlHours,
  });
  return NextResponse.json({ block });
}
