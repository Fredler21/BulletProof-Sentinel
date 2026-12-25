import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { listAllAssets } from "@/lib/server/assets";
import { scanAndRecord } from "@/lib/server/scanRunner";
import { refreshTorExitList } from "@/lib/server/torExits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Assets per run, oldest scan first. A daily cron (see vercel.json) with this
// batch size keeps a small fleet fresh without exceeding the function limit.
const BATCH = 5;
const MIN_AGE_MS = 20 * 60 * 60 * 1000; // skip anything scanned in the last 20h

function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (header.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(header), Buffer.from(expected));
}

/**
 * Scheduled scans. Vercel Cron calls this with `Authorization: Bearer
 * $CRON_SECRET`; any other scheduler can do the same.
 */
export async function GET(req: NextRequest): Promise<Response> {
  if (!authorized(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const now = Date.now();
  const due = (await listAllAssets(500))
    .filter((a) => !a.lastScanAt || now - a.lastScanAt > MIN_AGE_MS)
    .sort((a, b) => (a.lastScanAt ?? 0) - (b.lastScanAt ?? 0))
    .slice(0, BATCH);

  const results: Array<{ assetId: string; hostname: string; ok: boolean; score?: number; error?: string }> = [];
  for (const asset of due) {
    try {
      const scan = await scanAndRecord(asset);
      results.push({ assetId: asset.id, hostname: asset.hostname, ok: true, score: scan.score });
    } catch (err) {
      results.push({
        assetId: asset.id,
        hostname: asset.hostname,
        ok: false,
        error: err instanceof Error ? err.message : "scan failed",
      });
    }
  }
  const torExits = await refreshTorExitList();
  return NextResponse.json({ ok: true, scanned: results.length, results, torExits });
}
