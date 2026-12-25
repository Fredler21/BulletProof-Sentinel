/**
 * In-memory TTL cache for read-heavy API responses. Each warm serverless
 * instance keeps its own copy; that's fine — the goal is to absorb the
 * client's polling cadence (every few seconds) without re-querying Firestore.
 */
interface Entry<T> {
  value: T;
  expiresAt: number;
}

const store = new Map<string, Entry<unknown>>();
const MAX_ENTRIES = 500;
/** Fills in flight, so concurrent misses for one key share a single fetch. */
const pending = new Map<string, Promise<unknown>>();

function trim(): void {
  if (store.size <= MAX_ENTRIES) return;
  const first = store.keys().next().value;
  if (first !== undefined) store.delete(first);
}

export function getCached<T>(key: string): T | undefined {
  const hit = store.get(key);
  if (!hit) return undefined;
  if (hit.expiresAt <= Date.now()) {
    store.delete(key);
    return undefined;
  }
  return hit.value as T;
}

export function setCached<T>(key: string, value: T, ttlMs: number): void {
  store.set(key, { value, expiresAt: Date.now() + ttlMs });
  trim();
}

export async function cached<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
): Promise<T> {
  const hit = getCached<T>(key);
  if (hit !== undefined) return hit;
  const inFlight = pending.get(key);
  if (inFlight) return (await inFlight) as T;
  const fill = (async () => {
    const value = await fetcher();
    setCached(key, value, ttlMs);
    return value;
  })();
  pending.set(key, fill);
  try {
    return await fill;
  } finally {
    if (pending.get(key) === fill) pending.delete(key);
  }
}

export function invalidate(key: string): void {
  store.delete(key);
}

/** Drop every key that starts with the prefix (e.g. "events:"). */
export function invalidatePrefix(prefix: string): void {
  for (const k of store.keys()) {
    if (k.startsWith(prefix)) store.delete(k);
  }
}

/** Test helper: clear the whole cache. */
export function clearCache(): void {
  store.clear();
  pending.clear();
}
