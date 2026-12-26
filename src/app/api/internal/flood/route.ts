import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { floodSecret } from "@/lib/floodConfig";
import type { FloodReport } from "@/lib/floodWindow";
import { isIp } from "@/lib/ip";
import { recordFlood } from "@/lib/server/detections";

export const runtime = "nodejs";

const MAX_COUNT = 1_000_000;
const MAX_PATHS = 3;
const MAX_PATH_LENGTH = 200;

/**
 * The edge middleware is the only caller. It signs with INTERNAL_SECRET, or
 * with CRON_SECRET when that is unset or empty; without either, every call
 * is refused.
 */
function authorized(req: NextRequest): boolean {
  const secret = floodSecret();
  if (!secret) return false;
  const given = Buffer.from(req.headers.get("x-internal-secret") ?? "");
  const expected = Buffer.from(secret);
  if (given.length !== expected.length) return false;
  return timingSafeEqual(given, expected);
}

function parseReport(raw: unknown): FloodReport | null {
  if (!raw || typeof raw !== "object") return null;
  const { ip, count, topPaths } = raw as Record<string, unknown>;
  if (typeof ip !== "string" || !isIp(ip)) return null;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > MAX_COUNT) return null;
  if (!Array.isArray(topPaths) || topPaths.length > MAX_PATHS) return null;
  const paths: string[] = [];
  for (const p of topPaths) {
    if (typeof p !== "string" || p.length > MAX_PATH_LENGTH) return null;
    paths.push(p);
  }
  return { ip, count, topPaths: paths };
}

/** Flood report receiver: one call per flooding address per cooldown. */
export async function POST(req: NextRequest): Promise<Response> {
  if (!authorized(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const report = parseReport(await req.json().catch(() => null));
  if (!report) {
    return NextResponse.json({ error: "invalid_report" }, { status: 400 });
  }
  await recordFlood(report);
  return NextResponse.json({ ok: true });
}
