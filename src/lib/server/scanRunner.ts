import { updateAssetAfterScan } from "@/lib/server/assets";
import { recordSecurityEvent } from "@/lib/server/events";
import { runScan } from "@/lib/server/scanner";
import type { Asset, ScanResult } from "@/lib/types";

/**
 * Runs a scan, stores the summary on the asset, and raises an event (and so
 * an alert) when the result is high or critical. Shared by the manual
 * /api/scans endpoint and the scheduled /api/cron/scans job.
 */
export async function scanAndRecord(asset: Asset): Promise<ScanResult> {
  const result = await runScan(asset, asset.ownerUid);
  await updateAssetAfterScan(asset.id, {
    lastScanAt: result.createdAt,
    lastScore: result.score,
    lastSeverity: result.severity,
  });
  if (result.severity === "high" || result.severity === "critical") {
    await recordSecurityEvent({
      type: "scan.suspicious",
      severity: result.severity,
      message: `Scan flagged ${asset.hostname}: ${result.findings.length} findings (score ${result.score}).`,
      route: asset.url,
      ownerUid: asset.ownerUid,
      metadata: { assetId: asset.id, scanId: result.id, score: result.score },
    });
  }
  return result;
}
