import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, resetFakeFirebase } from "@/lib/firebase/fake";
import { clearCache } from "@/lib/server/cache";
import { recordSecurityEvent } from "@/lib/server/events";
import {
  failFastOnQuota,
  isInQuotaBackoff,
  isQuotaError,
  resetQuotaGuards,
} from "@/lib/server/quotaGuard";

const savedEnv = { ...process.env };

/** What Firestore throws when read quota runs out: gRPC code 8. */
function quotaShaped(): Error {
  return Object.assign(new Error("8 RESOURCE_EXHAUSTED: Quota exceeded."), { code: 8 });
}

beforeEach(() => {
  resetFakeFirebase();
  clearCache();
  resetQuotaGuards();
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  process.env = { ...savedEnv };
  resetQuotaGuards();
});

describe("quota errors inside transactions", () => {
  it("reach the transaction runner without a gRPC code, so Firestore does not retry them, and arm the backoff", async () => {
    process.env.AUTO_BLOCK_ENABLED = "true";
    // Stands in for Firestore's runner: every read fails on quota. The real
    // runner retries any error whose `code` is 8 after a 30 to 90 s backoff,
    // five times, so record what the callback throws instead of retrying.
    const seen: unknown[] = [];
    vi.spyOn(fakeDb, "runTransaction").mockImplementation((async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        get: async () => {
          throw quotaShaped();
        },
        set: () => tx,
        update: () => tx,
        delete: () => tx,
      };
      try {
        return await fn(tx);
      } catch (err) {
        seen.push(err);
        throw err;
      }
    }) as typeof fakeDb.runTransaction);

    const started = Date.now();
    await recordSecurityEvent({
      type: "auth.login.failure",
      severity: "medium",
      message: "Sign in failed",
      ip: "203.0.113.190",
      route: "/login",
    });

    expect(Date.now() - started).toBeLessThan(1000);
    // One for the detections, one for the auto rules.
    expect(seen).toHaveLength(2);
    for (const err of seen) {
      expect(isQuotaError(err)).toBe(true);
      expect(err).not.toHaveProperty("code");
    }
    expect(isInQuotaBackoff()).toBe(true);
  });

  it("leaves every other error as it was, so contention retries still happen", async () => {
    const aborted = Object.assign(new Error("10 ABORTED: Too much contention"), { code: 10 });
    await expect(failFastOnQuota(async () => Promise.reject(aborted))(undefined)).rejects.toBe(aborted);
    await expect(failFastOnQuota(async (n: number) => n + 1)(1)).resolves.toBe(2);
  });
});
