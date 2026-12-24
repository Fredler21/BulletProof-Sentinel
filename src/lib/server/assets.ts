import { randomBytes } from "node:crypto";
import { resolveTxt } from "node:dns/promises";
import { adminDb } from "@/lib/firebase/admin";
import { assertPublicHttpUrl } from "@/lib/server/urlSafety";
import type { Asset, ThreatSeverity } from "@/lib/types";

const COL = "assets";

export interface CreateAssetInput {
  ownerUid: string;
  name: string;
  url: string;
}

export function newVerificationToken(): string {
  return `sentinel-verify=${randomBytes(16).toString("hex")}`;
}

export async function createAsset(input: CreateAssetInput): Promise<Asset> {
  // Throws UnsafeUrlError for private / internal / unresolvable hosts.
  const url = await assertPublicHttpUrl(input.url, { scanTarget: true });
  const doc = adminDb.collection(COL).doc();
  const asset: Asset = {
    id: doc.id,
    ownerUid: input.ownerUid,
    name: input.name.trim().slice(0, 120) || url.hostname,
    url: url.toString(),
    hostname: url.hostname,
    createdAt: Date.now(),
    lastScanAt: null,
    lastScore: null,
    lastSeverity: null,
    verified: false,
    verificationToken: newVerificationToken(),
    verifiedAt: null,
    verifiedVia: null,
  };
  await doc.set(asset);
  return asset;
}

export async function listAssets(ownerUid: string): Promise<Asset[]> {
  // Composite index: assets (ownerUid ASC, createdAt DESC).
  const snap = await adminDb
    .collection(COL)
    .where("ownerUid", "==", ownerUid)
    .orderBy("createdAt", "desc")
    .limit(500)
    .get();
  return snap.docs.map((d) => d.data() as Asset);
}

export async function getAsset(
  id: string,
  ownerUid: string,
): Promise<Asset | null> {
  const doc = await adminDb.collection(COL).doc(id).get();
  const data = doc.data() as Asset | undefined;
  if (!data || data.ownerUid !== ownerUid) return null;
  return data;
}

export async function deleteAsset(
  id: string,
  ownerUid: string,
): Promise<void> {
  const asset = await getAsset(id, ownerUid);
  if (!asset) return;
  await adminDb.collection(COL).doc(id).delete();
}

export async function updateAssetAfterScan(
  id: string,
  patch: { lastScanAt: number; lastScore: number; lastSeverity: ThreatSeverity },
): Promise<void> {
  await adminDb.collection(COL).doc(id).update(patch);
}

/** Assets whose owner has opted in to scheduled scans (see /api/cron/scans). */
export async function listAllAssets(limit = 200): Promise<Asset[]> {
  const snap = await adminDb
    .collection(COL)
    .orderBy("createdAt", "desc")
    .limit(limit)
    .get();
  return snap.docs.map((d) => d.data() as Asset);
}

export type VerifyOutcome =
  | { ok: true; via: "dns" | "http" }
  | { ok: false; reason: string };

async function checkDnsToken(hostname: string, token: string): Promise<boolean> {
  const names = [`_sentinel.${hostname}`, hostname];
  for (const name of names) {
    try {
      const records = await resolveTxt(name);
      if (records.some((chunks) => chunks.join("").trim() === token)) return true;
    } catch {
      /* NXDOMAIN or no TXT; try the next name */
    }
  }
  return false;
}

async function checkHttpToken(origin: string, token: string): Promise<boolean> {
  try {
    const res = await fetch(`${origin}/.well-known/sentinel-verify.txt`, {
      redirect: "manual",
      signal: AbortSignal.timeout(6000),
      headers: { "user-agent": "BulletproofSentinelAI/1.0 (+ownership-check)" },
    });
    if (!res.ok) return false;
    const body = (await res.text()).slice(0, 2048);
    return body.split(/\r?\n/).some((line) => line.trim() === token);
  } catch {
    return false;
  }
}

/**
 * Proves the caller controls the asset's host. Either a DNS TXT record on
 * `_sentinel.<host>` (or the apex) or a file at
 * `/.well-known/sentinel-verify.txt` must contain the asset's token.
 */
export async function verifyAssetOwnership(asset: Asset): Promise<VerifyOutcome> {
  const token = asset.verificationToken;
  if (!token) return { ok: false, reason: "This asset has no verification token." };
  const url = new URL(asset.url);
  if (await checkDnsToken(url.hostname, token)) {
    await markVerified(asset.id, "dns");
    return { ok: true, via: "dns" };
  }
  if (await checkHttpToken(url.origin, token)) {
    await markVerified(asset.id, "http");
    return { ok: true, via: "http" };
  }
  return {
    ok: false,
    reason:
      "Token not found. Add it as a DNS TXT record on _sentinel." +
      url.hostname +
      " or serve it at " +
      url.origin +
      "/.well-known/sentinel-verify.txt, then try again.",
  };
}

async function markVerified(id: string, via: "dns" | "http"): Promise<void> {
  await adminDb
    .collection(COL)
    .doc(id)
    .update({ verified: true, verifiedAt: Date.now(), verifiedVia: via });
}
