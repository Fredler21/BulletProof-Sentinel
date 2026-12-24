import type { Query } from "firebase-admin/firestore";

/**
 * Runs `base.orderBy(field, dir).limit(limit)`. Firestore needs a composite
 * index for a filtered + ordered query (see firestore.indexes.json). If the
 * index has not been deployed yet the query fails with FAILED_PRECONDITION;
 * rather than break the page we fall back to a bounded unordered read and
 * sort in memory, and log the console link Firestore provides so the index
 * can be created. Deploy indexes with: firebase deploy --only firestore:indexes
 */
const warned = new Set<string>();

export function isMissingIndexError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: number | string; message?: string };
  const code = typeof e.code === "string" ? e.code.toUpperCase() : e.code;
  const msg = (e.message ?? "").toLowerCase();
  return (
    (code === 9 || code === "FAILED_PRECONDITION" || code === "FAILED-PRECONDITION") &&
    msg.includes("index")
  );
}

export async function getOrdered<T extends object>(
  base: Query,
  field: string,
  dir: "asc" | "desc",
  limit: number,
  fallbackBound = 500,
): Promise<T[]> {
  try {
    const snap = await base.orderBy(field, dir).limit(limit).get();
    return snap.docs.map((d) => d.data() as T);
  } catch (err) {
    if (!isMissingIndexError(err)) throw err;
    const key = `${field}:${dir}`;
    if (!warned.has(key)) {
      warned.add(key);
      // eslint-disable-next-line no-console
      console.warn(
        "[firestore] composite index missing, falling back to in-memory sort. Deploy firestore.indexes.json.",
        err instanceof Error ? err.message : err,
      );
    }
    const snap = await base.limit(Math.max(limit, fallbackBound)).get();
    const rows = snap.docs.map((d) => d.data() as T);
    const num = (row: T) => Number((row as Record<string, unknown>)[field] ?? 0);
    rows.sort((a, b) => (dir === "asc" ? num(a) - num(b) : num(b) - num(a)));
    return rows.slice(0, limit);
  }
}
