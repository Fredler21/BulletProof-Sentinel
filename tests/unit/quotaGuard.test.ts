import { beforeEach, describe, expect, it } from "vitest";
import {
  checkRateLimit,
  isQuotaError,
  resetQuotaGuards,
  shouldRecordHoneypotHit,
} from "@/lib/server/quotaGuard";

beforeEach(() => {
  resetQuotaGuards();
});

describe("checkRateLimit", () => {
  it("allows up to the limit in a window, then blocks with a retry hint", () => {
    for (let i = 0; i < 3; i += 1) {
      expect(checkRateLimit("t", "k", 3, 60_000).allow).toBe(true);
    }
    const blocked = checkRateLimit("t", "k", 3, 60_000);
    expect(blocked.allow).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(1);
  });

  it("keeps buckets and keys separate", () => {
    for (let i = 0; i < 3; i += 1) checkRateLimit("a", "k", 3, 60_000);
    expect(checkRateLimit("a", "k", 3, 60_000).allow).toBe(false);
    expect(checkRateLimit("b", "k", 3, 60_000).allow).toBe(true);
    expect(checkRateLimit("a", "other", 3, 60_000).allow).toBe(true);
  });
});

describe("shouldRecordHoneypotHit", () => {
  it("records the first hit and dedupes an identical one", () => {
    const first = shouldRecordHoneypotHit({ projectId: "p", ip: "1.2.3.4", path: "/.env" });
    expect(first.allow).toBe(true);
    const second = shouldRecordHoneypotHit({ projectId: "p", ip: "1.2.3.4", path: "/.env" });
    expect(second.allow).toBe(false);
  });

  it("rate limits one address across many paths", () => {
    const results: boolean[] = [];
    for (let i = 0; i < 12; i += 1) {
      results.push(
        shouldRecordHoneypotHit({ projectId: "p", ip: "5.6.7.8", path: `/probe-${i}` }).allow,
      );
    }
    expect(results.slice(0, 6).every(Boolean)).toBe(true);
    expect(results.slice(6).some((r) => r === false)).toBe(true);
  });
});

describe("isQuotaError", () => {
  it("recognises Firestore RESOURCE_EXHAUSTED shapes", () => {
    expect(isQuotaError({ code: 8, message: "x" })).toBe(true);
    expect(isQuotaError(new Error("Quota exceeded."))).toBe(true);
    expect(isQuotaError(new Error("NOT_FOUND"))).toBe(false);
    expect(isQuotaError(null)).toBe(false);
  });
});
