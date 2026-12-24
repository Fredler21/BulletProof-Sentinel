import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { cached } from "@/lib/server/cache";
import type { HoneypotTrap } from "@/lib/types";
import { recordSecurityEvent } from "@/lib/server/events";
import {
  isInQuotaBackoff,
  isQuotaError,
  markQuotaExceeded,
  shouldRecordHoneypotHit,
} from "@/lib/server/quotaGuard";

const TRAPS = "honeypots";

/** Trap record that aggregates every decoy file / API probe path. */
export const DECOY_TRAP_PATH = "/api/honeypot/decoy";

const DEFAULT_TRAPS: ReadonlyArray<
  Omit<HoneypotTrap, "id" | "createdAt" | "hits" | "lastHitAt">
> = [
  {
    name: "Fake Admin Portal",
    path: "/honeypot/admin",
    kind: "fake-admin",
    description: "Decoy admin login that captures unauthorized probing.",
  },
  {
    name: "Fake API Endpoint",
    path: "/api/honeypot/v1/users",
    kind: "fake-api",
    description: "Decoy API route returning realistic-looking errors.",
  },
  {
    name: "Hidden WP Path",
    path: "/honeypot/wp-login",
    kind: "hidden-route",
    description: "Trap for WordPress brute-force scanners.",
  },
  {
    name: "Decoy Files & Probes",
    path: DECOY_TRAP_PATH,
    kind: "hidden-route",
    description:
      "Fake .env, .git, config, backup and API responses served from 25+ scanner paths.",
  },
  {
    name: "WordPress XML-RPC",
    path: "/honeypot/xmlrpc",
    kind: "fake-api",
    description: "Fake xmlrpc.php that records credential attempts sent over XML-RPC.",
  },
  {
    name: "Database Admin Login",
    path: "/honeypot/phpmyadmin",
    kind: "fake-admin",
    description: "Fake phpMyAdmin sign-in that captures database credential attempts.",
  },
  {
    name: "File Upload Trap",
    path: "/honeypot/upload",
    kind: "fake-api",
    description: "Fake uploader that records webshell drop attempts with file names and hashes.",
  },
];

/** Creates any default trap that is missing (safe on existing deployments). */
export async function ensureDefaultTraps(): Promise<void> {
  const existing = await adminDb.collection(TRAPS).limit(100).get();
  const paths = new Set(
    existing.docs.map((d) => (d.data() as HoneypotTrap).path),
  );
  const missing = DEFAULT_TRAPS.filter((t) => !paths.has(t.path));
  if (missing.length === 0) return;
  const batch = adminDb.batch();
  const now = Date.now();
  for (const t of missing) {
    const ref = adminDb.collection(TRAPS).doc();
    const trap: HoneypotTrap = {
      id: ref.id,
      createdAt: now,
      hits: 0,
      lastHitAt: null,
      ...t,
    };
    batch.set(ref, trap);
  }
  await batch.commit();
}

export async function listTraps(): Promise<HoneypotTrap[]> {
  return cached("honeypots:traps", 60_000, async () => {
    await ensureDefaultTraps();
    const snap = await adminDb.collection(TRAPS).orderBy("createdAt").get();
    return snap.docs.map((d) => d.data() as HoneypotTrap);
  });
}

export interface TrapContext {
  ip: string | null;
  userAgent: string | null;
  method: string;
  /**
   * Which trap record should receive the hit counter. Defaults to `path`.
   * Decoy file routes pass DECOY_TRAP_PATH while keeping the real path on
   * the event so analysts still see exactly what was requested.
   */
  trapPath?: string;
}

export type TrapOutcome = "recorded" | "throttled" | "failed";

/**
 * Logs a hit on a built-in trap. Never throws: a Firestore outage or quota
 * error must not turn the decoy into a Next.js error page, which would tell
 * the attacker what this is. Hits from the same IP are rate limited and
 * deduplicated by the quota guard before anything is written.
 */
export async function triggerTrap(
  path: string,
  ctx: TrapContext,
): Promise<TrapOutcome> {
  try {
    const guard = shouldRecordHoneypotHit({
      projectId: "builtin",
      ip: ctx.ip,
      path,
    });
    if (!guard.allow) return "throttled";

    const trapPath = ctx.trapPath ?? path;
    if (!isInQuotaBackoff()) {
      const traps = await listTraps();
      const trap = traps.find((t) => t.path === trapPath);
      if (trap) {
        const now = Date.now();
        // Keep the cached copy current so the dashboard counter moves at once.
        trap.hits = (trap.hits ?? 0) + 1;
        trap.lastHitAt = now;
        void adminDb
          .collection(TRAPS)
          .doc(trap.id)
          .update({ hits: FieldValue.increment(1), lastHitAt: now })
          .catch((err: unknown) => {
            if (isQuotaError(err)) markQuotaExceeded();
          });
      }
    }

    await recordSecurityEvent({
      type: "honeypot.trigger",
      // A probe is noteworthy but not an incident on its own; credential
      // attempts (recorded separately) are what raise alerts.
      severity: "medium",
      message: `Honeypot triggered: ${path}`,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      route: path,
      metadata: { method: ctx.method, trapPath },
    });
    return "recorded";
  } catch (err) {
    if (isQuotaError(err)) markQuotaExceeded();
    // eslint-disable-next-line no-console
    console.warn(
      "[honeypot] trap hit not recorded:",
      err instanceof Error ? err.message : err,
    );
    return "failed";
  }
}
