import { adminDb } from "@/lib/firebase/admin";
import { isIp } from "@/lib/ip";
import { cached, invalidate } from "@/lib/server/cache";

/** The Tor Project's bulk exit list: one address per line. */
export const TOR_EXIT_URL = "https://check.torproject.org/torbulkexitlist";

const COL = "settings";
const DOC = "tor_exits";
const CACHE_KEY = "settings:tor_exits";
const CACHE_TTL_MS = 60 * 60_000;

interface TorExitsDoc {
  ips: string[];
  fetchedAt: number;
}

async function readIps(): Promise<string[]> {
  const snap = await adminDb.collection(COL).doc(DOC).get();
  if (!snap.exists) return [];
  const ips = (snap.data() as Partial<TorExitsDoc> | undefined)?.ips;
  return Array.isArray(ips) ? ips : [];
}

/**
 * Downloads the exit list and stores the valid addresses. Never throws: any
 * failure (network, timeout, bad status, empty list) leaves the stored list
 * alone and returns its size.
 */
export async function refreshTorExitList(fetchImpl: typeof fetch = fetch): Promise<number> {
  try {
    const res = await fetchImpl(TOR_EXIT_URL, {
      signal: AbortSignal.timeout(10_000),
      headers: { accept: "text/plain" },
    });
    if (!res.ok) throw new Error("tor list status " + res.status);
    const ips = (await res.text())
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "" && !line.startsWith("#") && isIp(line) !== 0);
    if (ips.length === 0) throw new Error("empty tor list");
    const doc: TorExitsDoc = { ips, fetchedAt: Date.now() };
    await adminDb.collection(COL).doc(DOC).set(doc);
    invalidate(CACHE_KEY);
    return ips.length;
  } catch {
    try {
      return (await readIps()).length;
    } catch {
      return 0;
    }
  }
}

export async function isTorExit(ip: string): Promise<boolean> {
  const set = await cached(CACHE_KEY, CACHE_TTL_MS, async () => new Set(await readIps()));
  return set.has(ip);
}
