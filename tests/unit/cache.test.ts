import { beforeEach, describe, expect, it, vi } from "vitest";
import { cached, clearCache } from "@/lib/server/cache";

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
});
