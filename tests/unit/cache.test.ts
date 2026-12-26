import { beforeEach, describe, expect, it, vi } from "vitest";
import { cached, clearCache, invalidate, invalidatePrefix } from "@/lib/server/cache";

describe("cached", () => {
  beforeEach(() => clearCache());

  it("shares one fill between concurrent misses for the same key", async () => {
    const fetcher = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 10));
      return "value";
    });
    const results = await Promise.all([
      cached("k", 1000, fetcher),
      cached("k", 1000, fetcher),
      cached("k", 1000, fetcher),
    ]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(results).toEqual(["value", "value", "value"]);
  });

  it("does not poison later calls after a rejected fill", async () => {
    const fetcher = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce("ok");
    await expect(cached("k", 1000, fetcher)).rejects.toThrow("boom");
    await expect(cached("k", 1000, fetcher)).resolves.toBe("ok");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("an invalidation during a fill makes the next read fetch again instead of joining or keeping the stale fill", async () => {
    for (const drop of [() => invalidate("alerts:recent:100"), () => invalidatePrefix("alerts:")]) {
      clearCache();
      let release: (v: string) => void = () => undefined;
      const stale = vi.fn(() => new Promise<string>((r) => (release = r)));
      const fresh = vi.fn(async () => "fresh");
      const first = cached("alerts:recent:100", 10_000, stale);
      // A write lands while the first read is still in flight.
      drop();
      await expect(cached("alerts:recent:100", 10_000, fresh)).resolves.toBe("fresh");
      release("stale");
      await expect(first).resolves.toBe("stale");
      // The stale fill finished last but must not overwrite the fresh value.
      await expect(cached("alerts:recent:100", 10_000, fresh)).resolves.toBe("fresh");
      expect(fresh).toHaveBeenCalledTimes(1);
    }
  });
});
